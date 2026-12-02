import type { RuralidadEntryPayload, SubmitEntryResponse } from '@ruralidad/shared';

export const TELEGRAM_CHAT_URL = 'https://t.me/saudivulgacionine';

export function formatTelegramRequest(
  payload: RuralidadEntryPayload,
  result: SubmitEntryResponse
): string {
  const periodos = payload.periodos
    .map(
      (periodo, index) =>
        [
          `Período ${index + 1}:`,
          `- Años: ${periodo.anio_inicio} - ${periodo.anio_culminacion}`,
          `- Estado: ${periodo.estado}`,
          `- Municipio: ${periodo.municipio}`,
          `- Parroquia: ${periodo.parroquia}`,
          `- Centro poblado: ${periodo.centro_poblado}`,
          `- Institución educativa: ${periodo.institucion_educativa}`,
        ].join('\n')
    )
    .join('\n\n');

  return [
    'Solicitud de Constancia de Ruralidad',
    `Código de referencia: ${result.id}`,
    '',
    `Nombres y apellidos: ${payload.nombres_apellidos}`,
    `Cédula: ${payload.cedula}`,
    `Correo: ${payload.correo}`,
    `Entidad federal: ${payload.entidad_federal}`,
    `Teléfono: ${payload.telefono}`,
    `Dirección: ${payload.direccion}`,
    '',
    periodos,
  ].join('\n');
}

export async function redirectToTelegram(
  payload: RuralidadEntryPayload,
  result: SubmitEntryResponse
): Promise<void> {
  const text = formatTelegramRequest(payload, result);
  const telegramUrl = new URL(TELEGRAM_CHAT_URL);
  telegramUrl.searchParams.set('text', text);
  window.location.assign(telegramUrl.toString());
}
