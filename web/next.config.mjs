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
  "/admin/:path*",
  "/results/update/:path*",
];

const nextConfig = {
  async headers() {
    return crewOnly.map((source) => ({
      source,
      headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" }],
    }));
  },
};

export default nextConfig;
