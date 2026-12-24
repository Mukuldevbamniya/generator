import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // ffmpeg-static resolves its binary relative to its own folder, so it must not be bundled.
  serverExternalPackages: ["ffmpeg-static", "archiver"],
};

export default nextConfig;
