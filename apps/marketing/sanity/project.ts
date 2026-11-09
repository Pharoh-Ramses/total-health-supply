export const projectId = "ls1p5cep";
export const dataset = "development";
export const apiVersion = "2026-02-01";

export const previewOrigin =
  process.env.NEXT_PUBLIC_MARKETING_URL?.replace(/\/$/, "") ||
  "http://localhost:3002";

export const studioPath = "/studio";

export const studioUrl = `${previewOrigin}${studioPath}`;

export const editorialTag = "marketing-editorial";

export const publishedRevalidateSeconds = 30;
