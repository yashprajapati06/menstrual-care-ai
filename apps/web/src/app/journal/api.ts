export type User = { id: number; name: string; email: string };
export type Flow = 'not_recorded' | 'light' | 'moderate' | 'heavy';
export type Period = { id: number; start_date: string; end_date: string | null; flow: Flow };

export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export async function request<T>(path: string, method = 'GET', body?: object): Promise<T> {
  let response: Response;
  try {
    response = await fetch('/api/v1' + path, {
      method, cache: 'no-store',
      ...(body && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    });
  } catch {
    throw new Error('Could not reach the app. Check that both local servers are running.');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const message = typeof data?.detail === 'string'
      ? data.detail
      : response.status === 422 ? 'Check the highlighted fields and try again.' : 'The request could not be completed.';
    throw new ApiError(response.status, message);
  }
  return data as T;
}
