import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["exceljs", "nodemailer", "imapflow", "mailparser"],
};

export default nextConfig;
