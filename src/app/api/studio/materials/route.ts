import { materialsFromUpload } from '@/platform/studio/materials';
import { loadSample, setMaterials, studioState } from '@/platform/studio/store';
export const dynamic = 'force-dynamic';

const MAX_FILES = 200;
const MAX_BYTES = 8 * 1024 * 1024;

/**
 * Load a new bank's raw materials: multipart upload (bankName + files), or
 * ?sample=<id> for a shipped bundle (Yapı Kredi, İş Bankası, Kapadokya, Lakeside).
 */
export async function POST(req: Request) {
  try {
    const sample = new URL(req.url).searchParams.get('sample');
    if (sample) {
      setMaterials(loadSample(sample));
      return Response.json(studioState());
    }
    const form = await req.formData();
    const bankName = String(form.get('bankName') ?? '');
    const files = form.getAll('files').filter((f): f is File => typeof f !== 'string');
    if (!files.length) throw new Error('No files uploaded');
    if (files.length > MAX_FILES) throw new Error(`At most ${MAX_FILES} files`);
    if (files.reduce((n, f) => n + f.size, 0) > MAX_BYTES)
      throw new Error('Upload is larger than 8 MB');
    const uploads = await Promise.all(
      files.map(async (f) => ({ name: f.name, text: await f.text() }))
    );
    setMaterials(materialsFromUpload(bankName, uploads));
    return Response.json(studioState());
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 400 });
  }
}
