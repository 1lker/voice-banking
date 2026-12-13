import fs from 'node:fs';
import path from 'node:path';
import { materialsFromUpload } from '@/platform/studio/materials';
import { setMaterials, studioState } from '@/platform/studio/store';
export const dynamic = 'force-dynamic';

const MAX_FILES = 200;
const MAX_BYTES = 8 * 1024 * 1024;

const SAMPLES: Record<string, string> = { lakeside: 'Lakeside Federal Credit Union' };

function walk(dir: string, base = dir): string[] {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap((d) =>
      d.isDirectory()
        ? walk(path.join(dir, d.name), base)
        : [path.relative(base, path.join(dir, d.name))]
    );
}

/**
 * Load a new bank's raw materials: multipart upload (bankName + files), or
 * ?sample=lakeside for a shipped second bank the compiler has never seen.
 */
export async function POST(req: Request) {
  try {
    const sample = new URL(req.url).searchParams.get('sample');
    if (sample) {
      if (!SAMPLES[sample]) throw new Error(`Unknown sample ${sample}`);
      const dir = path.join(process.cwd(), 'studio-materials', 'samples', sample);
      const uploads = walk(dir).map((rel) => ({
        name: rel,
        text: fs.readFileSync(path.join(dir, rel), 'utf8')
      }));
      setMaterials(materialsFromUpload(SAMPLES[sample], uploads));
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
