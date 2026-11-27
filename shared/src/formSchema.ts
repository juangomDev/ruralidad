/**
 * Esquema canónico del formulario maestro-detalle de Ruralidad en monolith-backend.
 * Compartido entre el script setup-form, el plugin y la web de analista.
 */

export const DEFAULT_FORM_SLUG = 'solicitud-ruralidad';
export const DEFAULT_FORM_TITLE = 'Solicitud de Constancia de Ruralidad';
export const DEFAULT_DPT_SHORT_CODE = 'LbSczxHwXc';
export const DEFAULT_DPT_ROOT_ID = 'entity-c65f62ac-40ec-48fc-a6af-ec667b2bd48d';

export interface BackendFieldDefinition {
  name: string;
  label: string;
  type: 'string' | 'number' | 'boolean' | 'date' | 'array' | 'object';
  required: boolean;
  options?: string[];
  itemsSchema?: BackendFieldDefinition[];
  resolutionItemsSchema?: BackendFieldDefinition[];
}

export const RURALIDAD_ENTRY_FIELDS_SCHEMA: BackendFieldDefinition[] = [
  { name: 'nombres_apellidos', label: 'Nombres y Apellidos', type: 'string', required: true },
  { name: 'cedula', label: 'Cédula de Identidad', type: 'string', required: true },
  { name: 'correo', label: 'Correo Electrónico', type: 'string', required: true },
  { name: 'entidad_federal', label: 'Entidad Federal', type: 'string', required: true },
  { name: 'telefono', label: 'Teléfono celular', type: 'string', required: true },
  { name: 'direccion', label: 'Dirección de Habitación', type: 'string', required: true },
  {
    name: 'periodos',
    label: 'Períodos y Ubicaciones Geográficas',
    type: 'array',
    required: true,
    itemsSchema: [
      { name: 'anio_inicio', label: 'Año de inicio', type: 'number', required: true },
      { name: 'anio_culminacion', label: 'Año de culminación', type: 'number', required: true },
      { name: 'estado', label: 'Estado', type: 'string', required: true },
      { name: 'municipio', label: 'Municipio', type: 'string', required: true },
      { name: 'parroquia', label: 'Parroquia', type: 'string', required: true },
      { name: 'centro_poblado', label: 'Centro Poblado / Sector / Caserío', type: 'string', required: true },
      { name: 'institucion_educativa', label: 'Institución educativa donde trabaja', type: 'string', required: true },
    ],
    resolutionItemsSchema: [
      { name: 'es_rural', label: 'Es Rural', type: 'boolean', required: true },
      { name: 'poblacion', label: 'Población', type: 'number', required: true },
      { name: 'censo', label: 'Censo', type: 'string', required: true, options: ['2001', '2011'] },
    ],
  },
];

export const RURALIDAD_RESOLUTION_FIELDS_SCHEMA: BackendFieldDefinition[] = [
  { name: 'numero_oficio', label: 'N° de Oficio', type: 'string', required: false },
  { name: 'observaciones', label: 'Observaciones / Motivo', type: 'string', required: false },
];

export interface CreateRuralidadFormPayload {
  slug: string;
  title: string;
  folderId: string;
  allowedResolutionStates: ['VALID', 'INVALID'];
  entryFieldsSchema: BackendFieldDefinition[];
  resolutionFieldsSchema: BackendFieldDefinition[];
}

/** Construye el cuerpo exacto esperado por POST /api/v1/forms. */
export function buildCreateRuralidadFormPayload(options: {
  folderId: string;
  slug?: string;
  title?: string;
}): CreateRuralidadFormPayload {
  return {
    slug: (options.slug || DEFAULT_FORM_SLUG).trim(),
    title: (options.title || DEFAULT_FORM_TITLE).trim(),
    folderId: options.folderId.trim(),
    allowedResolutionStates: ['VALID', 'INVALID'],
    entryFieldsSchema: RURALIDAD_ENTRY_FIELDS_SCHEMA,
    resolutionFieldsSchema: RURALIDAD_RESOLUTION_FIELDS_SCHEMA,
  };
}
