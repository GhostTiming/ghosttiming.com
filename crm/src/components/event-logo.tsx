"use client";

import { useState } from "react";

const sizeClass = {
  list: "size-8",
  header: "size-14",
} as const;

export function EventLogo(props: {
  url?: string | null;
  name: string;
  size?: "list" | "header";
  tone?: "light" | "dark";
}) {
  return <EventLogoInner key={props.url ?? ""} {...props} />;
}

function EventLogoInner({
  url,
  name,
  size = "list",
}: {
  url?: string | null;
  name: string;
  size?: "list" | "header";
  tone?: "light" | "dark";
}) {
  const [failed, setFailed] = useState(false);
  const frame = `${sizeClass[size]} shrink-0 overflow-hidden rounded-lg`;

  // No logo, no placeholder: a generic icon on every row is just noise.
  if (!url || failed) return null;

  return (
    // External catalog logos come from arbitrary CDNs.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={url}
      alt=""
      title={name}
      width={size === "header" ? 56 : 32}
      height={size === "header" ? 56 : 32}
      className={`${frame} bg-white object-cover`}
      onError={() => setFailed(true)}
    />
  );
}
