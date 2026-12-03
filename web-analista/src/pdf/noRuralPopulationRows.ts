import type { PeriodoCombinado } from '@ruralidad/shared';

export interface NoRuralPopulationRowDescriptor {
  id: string;
  entidadFederal: string;
}

function normalizedParts(parts: readonly string[]): string {
  return JSON.stringify(parts.map((part) => part.trim().toLocaleLowerCase()));
}

/**
 * Construye las filas territoriales del oficio urbano, evitando repetir estados y municipios
 * cuando una solicitud incluye varios períodos de la misma ubicación.
 */
export function buildNoRuralPopulationRowDescriptors(
  periodos: readonly PeriodoCombinado[]
): NoRuralPopulationRowDescriptor[] {
  const rows = new Map<string, NoRuralPopulationRowDescriptor>();

  const addRow = (id: string, entidadFederal: string) => {
    if (!rows.has(id)) rows.set(id, { id, entidadFederal });
  };

  for (const periodo of periodos) {
    const estado = periodo.estado.trim();
    const municipio = periodo.municipio.trim();
    const parroquia = periodo.parroquia.trim();
    const centroPoblado = periodo.centro_poblado.trim();
    const institucion = periodo.institucion_educativa.trim();

    addRow(
      `estado:${normalizedParts([estado])}`,
      `Estado ${estado}`
    );
    addRow(
      `municipio:${normalizedParts([estado, municipio])}`,
      `Municipio ${municipio}`
    );

    const parroquiaLines = [`Parroquia ${parroquia}`];
    if (centroPoblado) parroquiaLines.push(`(${centroPoblado})`);
    if (institucion) parroquiaLines.push(institucion);
    addRow(
      `parroquia:${normalizedParts([estado, municipio, parroquia, centroPoblado, institucion])}`,
      parroquiaLines.join('\n')
    );
  }

  return [...rows.values()];
}
