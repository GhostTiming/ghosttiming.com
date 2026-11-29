-- One shared way to turn a catalog listing into a CRM lead, used by the app
-- (startProspectFromListing) and by Claude's daily outreach run, so both
-- create the same prospect, event and occurrence records.
CREATE OR REPLACE FUNCTION crm.start_prospect_from_listing(p_listing_id text, p_user_id uuid)
RETURNS uuid
LANGUAGE plpgsql
AS $$
DECLARE
  v_prospect_id uuid;
  v_event_id uuid;
BEGIN
  WITH selected_edition AS (
    SELECT id
    FROM catalog.race_editions
    WHERE race_listing_id = p_listing_id AND is_future = true
    ORDER BY starts_at ASC NULLS LAST
    LIMIT 1
  ),
  legacy_stage AS (
    SELECT COALESCE(
      CASE
        WHEN listing_dates.event_at IS NOT NULL
          AND (listing_dates.event_at AT TIME ZONE 'America/New_York')::date
            < (now() AT TIME ZONE 'America/New_York')::date
          THEN 'past_event'
        WHEN notes.qualification_status ILIKE 'disqualified%' THEN 'disqualified'
        WHEN notes.qualification_status ILIKE 'unqualified%' THEN 'unqualified'
      END,
      'cold'
    ) AS key
    FROM (SELECT 1) AS dummy
    LEFT JOIN catalog.lead_notes notes ON notes.race_listing_id = p_listing_id
    LEFT JOIN LATERAL (
      SELECT COALESCE(
        (
          SELECT re.starts_at
          FROM catalog.race_editions re
          WHERE re.race_listing_id = p_listing_id AND re.is_future = true
          ORDER BY re.starts_at ASC NULLS LAST
          LIMIT 1
        ),
        listing.next_start_at
      ) AS event_at
      FROM catalog.race_listings listing
      WHERE listing.id = p_listing_id
    ) listing_dates ON true
  ),
  chosen_stage AS (
    SELECT stage.id, stage.key
    FROM crm.pipeline_stages stage
    JOIN legacy_stage ON stage.key = legacy_stage.key
    WHERE stage.pipeline = 'prospect' AND stage.is_active = true
  )
  INSERT INTO crm.prospects
    (race_listing_id, race_edition_id, assigned_user_id, stage_id, closed_at)
  SELECT p_listing_id, selected_edition.id, p_user_id, chosen_stage.id,
    CASE WHEN chosen_stage.key IN ('disqualified', 'unqualified', 'closed_lost', 'past_event')
      THEN now() ELSE NULL END
  FROM chosen_stage
  LEFT JOIN selected_edition ON true
  ON CONFLICT (race_listing_id, (coalesce(race_edition_id, '')))
  DO UPDATE SET updated_at = now()
  RETURNING id INTO v_prospect_id;

  IF v_prospect_id IS NULL THEN
    RAISE EXCEPTION 'Could not start this lead.';
  END IF;

  SELECT event_id INTO v_event_id FROM crm.prospects WHERE id = v_prospect_id;
  IF v_event_id IS NULL THEN
    WITH source AS (
      SELECT p.id, p.race_edition_id, listing.name,
        COALESCE(edition.starts_at, listing.next_start_at) AS race_date,
        COALESCE(edition.edition_year,
          EXTRACT(YEAR FROM listing.next_start_at)::integer) AS occurrence_year,
        COALESCE(edition.timezone, listing.timezone) AS timezone,
        COALESCE(listing.registration_url, listing.external_race_url)
          AS registration_url,
        listing.street, listing.street2, listing.city, listing.state,
        listing.zipcode
      FROM crm.prospects p
      JOIN catalog.race_listings listing ON listing.id = p.race_listing_id
      LEFT JOIN catalog.race_editions edition ON edition.id = p.race_edition_id
      WHERE p.id = v_prospect_id
    ),
    inserted_event AS (
      INSERT INTO crm.events
        (name, catalog_race_listing_id, source_type, website)
      SELECT name, p_listing_id, 'other', registration_url FROM source
      RETURNING id
    ),
    inserted_occurrence AS (
      INSERT INTO crm.event_occurrences
        (event_id, catalog_race_edition_id, occurrence_year, race_date,
         timezone, registration_url_override, street_override,
         street2_override, city_override, state_override, zipcode_override)
      SELECT event.id, source.race_edition_id, source.occurrence_year,
        source.race_date, source.timezone, source.registration_url,
        source.street, source.street2, source.city, source.state,
        source.zipcode
      FROM source CROSS JOIN inserted_event event
      RETURNING id, event_id
    )
    UPDATE crm.prospects
    SET event_id = occurrence.event_id, occurrence_id = occurrence.id,
      updated_at = now()
    FROM inserted_occurrence occurrence
    WHERE prospects.id = v_prospect_id;
  END IF;

  UPDATE crm.contact_methods
  SET prospect_id = v_prospect_id, updated_at = now()
  WHERE race_listing_id = p_listing_id AND prospect_id IS NULL;

  RETURN v_prospect_id;
END;
$$;
