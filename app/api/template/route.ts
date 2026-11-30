import { templateWorkbook } from "@/lib/upload";

export async function GET() {
  const buf = await templateWorkbook();
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="Glowleaf_Input_Template.xlsx"',
    },
  });
}
