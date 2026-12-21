import { downloadFile } from './download-file';

export async function savePdf(response: Response, filename = 'menstrual-care-consultation.pdf') {
  if (!response.ok || !response.headers.get('content-type')?.startsWith('application/pdf')) {
    throw new Error('PDF download failed');
  }
  downloadFile(await response.blob(), filename);
}
