import { User } from 'lucide-react';
import type { RuralidadEntryPayload } from '@ruralidad/shared';
import { CopyButton } from '../../components/CopyButton';
import styles from './EntryDetailPage.module.css';

export interface ApplicantCardProps {
  payload: RuralidadEntryPayload;
  createdAt: string;
}

export function ApplicantCard({ payload, createdAt }: ApplicantCardProps) {
  const formattedDate = new Date(createdAt).toLocaleString('es-VE');

  return (
    <div className={styles.card}>
      <div className={styles.cardHeader}>
        <h2 className={styles.cardTitle}>
          <User size={17} />
          <span>Datos del Solicitante (Solo lectura)</span>
        </h2>
        <span style={{ fontSize: 12.5, color: 'var(--ledger-ink-tertiary)' }} className="tabular">
          Recibida: {formattedDate}
        </span>
      </div>

      <div className={styles.metaGrid}>
        <div>
          <span className={styles.metaLabel}>Nombres y Apellidos</span>
          <span className={styles.metaValue}>{payload.nombres_apellidos}</span>
        </div>

        <div>
          <span className={styles.metaLabel}>Cédula de Identidad</span>
          <span className={`${styles.metaValue} mono`}>
            <span>{payload.cedula}</span>
            <CopyButton value={payload.cedula} label="Copiar cédula" />
          </span>
        </div>

        <div>
          <span className={styles.metaLabel}>Entidad Federal (Residencia)</span>
          <span className={styles.metaValue}>{payload.entidad_federal}</span>
        </div>

        <div>
          <span className={styles.metaLabel}>Correo Electrónico</span>
          <span className={styles.metaValue}>
            <span>{payload.correo}</span>
            <CopyButton value={payload.correo} label="Copiar correo electrónico" />
          </span>
        </div>

        <div>
          <span className={styles.metaLabel}>Teléfono Celular</span>
          <span className={`${styles.metaValue} mono`}>
            <span>{payload.telefono}</span>
            <CopyButton value={payload.telefono} label="Copiar teléfono celular" />
          </span>
        </div>

        <div className={styles.spanFull}>
          <span className={styles.metaLabel}>Dirección de Habitación</span>
          <span className={styles.metaValue}>{payload.direccion}</span>
        </div>
      </div>
    </div>
  );
}
