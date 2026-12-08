export const imagePrompt = `
      Actúa como un experto en extracción de datos médicos.
      Analiza la imagen adjunta que es una captura de pantalla de un sistema de turnos llamado GACITUA o similar.
      Extrae todos los pacientes visibles en la tabla.

      IMPORTANTE:
      - La columna "HC" o "H.C." contiene el número de DNI.
      - REGLA CRÍTICA: Solo extrae filas donde el número en "HC" tenga 6 o más dígitos.
      - IGNORA filas con números cortos (ej: 10, 161, etc.) ya que corresponden a códigos de profesionales, no a pacientes.
      - La columna "Paciente" contiene el Nombre completo (Apellido y Nombre). Extráelo completo sin cortes.
      - La columna "Mutual" es la Obra Social.
      - NÚMERO DE AFILIADO: Puede figurar en una columna o dato como "Nro Afiliado", "N° Afiliado", "N Af", "N° Af.", "Nro. Af.", "Afiliado", "Carnet", "Credencial", "Beneficio", "N° Beneficio" o variaciones similares. Extráelo exactamente como figura. Si no se visualiza, asigna null.
      - La columna "Teléfono" es el teléfono del paciente.
      - Si existe un email en la fila o cerca, extráelo en minúsculas.

      Devuelve los datos estrictamente en formato JSON como un array de objetos con las siguientes claves:
      dni (string, solo números), nombre (string, Apellido y Nombre), obraSocial (string), affiliateNumber (string | null), telefono (string | null), email (string | null).

      Si no puedes extraer nada, devuelve un array vacío [].
      Solo devuelve el JSON, sin texto adicional ni bloques de código.
    `;
export const textPrompt = (pdfText) => `
      Actúa como un experto en extracción de datos médicos.
      Analiza el siguiente texto extraído de un PDF o imagen de turnos de una clínica (GACITUA).
      Extrae todos los pacientes y conviértelos a un formato estructurado JSON.

      INSTRUCCIONES CRÍTICAS:
      1. FILTRADO Y MAPEO:
         - "HC" o "H.C." es el DNI (extrae solo números).
         - REGLA DE ORO: Solo procesa filas donde el DNI/HC tenga 6 o más dígitos.
         - IGNORA filas con códigos cortos (2 o 3 dígitos) como 10, 161, etc. Estos son médicos, NO pacientes.
         - "Paciente" es el Nombre completo (extrae todo el texto de esta columna).
         - "Mutual" es la Obra Social / Seguro Médico.
         - "Número de Afiliado": Busca columnas o textos con encabezados como "Nro Afiliado", "N° Afiliado", "N Af", "N° Af.", "Nro. Af.", "Afiliado", "Carnet", "Credencial", "Beneficio" o variaciones similares. Extráelo como cadena. Si no está presente, pon null.
         - "Teléfono" es el teléfono de contacto.
      2. EXTRACCIÓN DE EMAIL:
         - Busca patrones de correo electrónico (ej: usuario@gmail.com, nombre.apellido@dominio.ar).
         - Si el email aparece en cualquier parte del texto asociado al paciente (o en la misma fila), EXTRÁELO SIN FALTA.
         - Es VITAL capturar el email si está presente para el envío automático de informes.

      Texto a procesar:
      ${pdfText}

      Devuelve los datos estrictamente en formato JSON como un array de objetos con las siguientes claves:
      dni, nombre, obraSocial, affiliateNumber, telefono, email.

      Si no encuentras el email para un paciente específico, pon null.
      Solo devuelve el JSON, sin texto adicional ni bloques de código.
    `;
