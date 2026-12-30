/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // pdfjs-dist runs only on the server (syllabus text extraction). Keeping it
  // external avoids bundling its worker and optional canvas code.
  serverExternalPackages: ["pdfjs-dist"],
};

export default nextConfig;
