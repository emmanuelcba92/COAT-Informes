import { auth } from '../services/firebase';

async function extract(kind, data) {
  const user = auth.currentUser;
  if (!user) throw new Error('Iniciá sesión para usar la lectura con IA.');
  const configured = import.meta.env.VITE_GEMINI_PROXY_URL?.trim();
  if (!configured) throw new Error('La lectura con IA todavía no está configurada.');
  const endpoint = new URL(configured);
  if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password || endpoint.search ||
      endpoint.hash || endpoint.pathname !== '/api/gemini/extract') throw new Error('Configuración de IA inválida.');
  const token = await user.getIdToken();
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ kind, data }),
    signal: AbortSignal.timeout(35000),
    redirect: 'error',
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !Array.isArray(result?.patients)) {
    const status = response.status;
    if (status === 401 || status === 403) throw new Error('Sesión vencida o sin permiso para usar la lectura con IA.');
    if (status === 429) throw new Error('La lectura con IA alcanzó el límite. Intentá más tarde.');
    if (status === 400 || status === 413) throw new Error('El archivo no es válido o supera el tamaño permitido.');
    throw new Error('La lectura con IA no está disponible. Podés completar los datos manualmente.');
  }
  return result.patients;
}

export const extractPatientsFromImage = (base64Image) => extract('image', base64Image);
export const extractPatientsFromText = (pdfText) => extract('text', pdfText);
