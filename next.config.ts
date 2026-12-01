import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Certificado raíz público de Supabase para verificar TLS en producción (src/servidor/db/tls.ts).
  outputFileTracingIncludes: { "/**/*": ["./certs/supabase-ca.crt"] },
};

export default nextConfig;
