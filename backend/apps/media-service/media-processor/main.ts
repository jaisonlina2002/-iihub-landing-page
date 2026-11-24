/**
 * Entry point of the media processor container (docker-compose: media-processor).
 * It only decodes and re-encodes images; it holds no database password, no
 * encryption key and no media disk. See media-store/image-processor.ts.
 */
import { createProcessorServer } from '../media-store/image-processor';

const token = (process.env.MEDIA_PROCESSOR_TOKEN ?? '').trim();
if (token.length < 32) {
  console.error('MEDIA_PROCESSOR_TOKEN must be set (at least 32 characters).');
  process.exit(1);
}
const port = Number(process.env.PORT ?? 4100);

createProcessorServer({ token }).listen(port, '0.0.0.0', () => {
  console.log(`media-processor listening on ${port}`);
});
