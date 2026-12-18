import { indexNowKey } from "@/infrastructure/indexnow";

export function GET() {
  return new Response(indexNowKey);
}
