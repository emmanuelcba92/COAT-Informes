# Lectura con Gemini en Informes COAT

Firebase Hosting sigue sirviendo el frontend. Un Worker de Cloudflare separado
recibe el token de Firebase, comprueba que la cuenta sea de COAT y tenga perfil,
y llama al modelo del servidor. No escribe en Firestore, no registra texto o imágenes
y no tiene credenciales de administrador. Acepta únicamente orígenes configurados.
El límite del Worker reduce abuso, pero no reemplaza las cuotas y alertas del proyecto de Gemini.

## Antes de activar

- No usar el nivel gratuito de Gemini con datos identificables de pacientes. Confirmar
  con COAT el proveedor, las condiciones de tratamiento de datos clínicos y la configuración
  aprobada. Probar con datos ficticios. Cambiar de lugar la clave no anonimiza la información.
- Revocar en Google las claves que hayan quedado en JavaScript. No poner la nueva en
  `VITE_GEMINI_API_KEY`, Git, logs ni conversaciones. La variable pública del frontend
  es solamente la URL del Worker.
- En el Worker `coat-informes-gemini`, configurar `GEMINI_API_KEY` y
  `FIREBASE_WEB_API_KEY` como secretos. La segunda es la clave web del proyecto
  Firebase existente, no una cuenta de servicio. No cambiar reglas ni habilitar un plan nuevo.
- Verificar los orígenes reales en `gemini-worker/wrangler.toml`. El endpoint queda
  desactivado hasta que se establezca `CLINICAL_AI_ENABLED=true` de forma deliberada.
  Mantener apagados los logs de solicitudes con carga clínica.

## Validar y publicar

1. `node --test gemini-worker/index.test.js`.
2. Desplegar el Worker con su configuración, preferentemente primero para datos ficticios.
   Verificar con una sesión COAT autorizada y una captura ficticia; sin token debe dar 401.
3. Compilar con `VITE_GEMINI_PROXY_URL=https://<worker>/api/gemini/extract npm run build`.
   Configurar solo esa URL pública también en cualquier otro hosting que construya desde GitHub.
4. Revisar que el build no incluya una credencial Gemini ni un llamado directo desde el
   navegador. Publicar únicamente Hosting de Firebase
   (`firebase deploy --only hosting --project informes-coat-a6688`) y subir los cambios
   revisados a GitHub. No publicar reglas ni modificar historial o datos.
5. Probar desde la URL que usa COAT, sin guardar. Si hay que desactivar la extracción,
   apagar la variable del Worker; la carga manual sigue disponible. Para cambios de
   frontend, revertir a un build sin credenciales Gemini, nunca al bundle con la clave expuesta.
