/** @type {import('next').NextConfig} */

// Crew-only pages stay reachable by direct link, but nothing on the public
// site links to them and search engines are told not to index them.
const crewOnly = [
  "/help_center.html",
  "/aerotrack-race-day-guide.html",
  "/timing",
  "/timing/:path*",
  "/crew/:path*",
  "/live/:path*",
  "/e/:path*",
  "/results/update/:path*",
];

const nextConfig = {
  async headers() {
    return [
      ...crewOnly.map((source) => ({
        source,
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" }],
      })),
      // The results update form and its confirm page must never be shown inside another site's
      // frame (a hidden frame could trick someone into pressing Confirm), and the confirm link in
      // the address must not be passed on to other sites.
      {
        source: "/results/update/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "X-Content-Type-Options", value: "nosniff" },
        ],
      },
    ];
  },
};

export default nextConfig;
