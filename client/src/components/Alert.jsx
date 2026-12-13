import { AlertCircle, AlertTriangle, CheckCircle2, Info } from 'lucide-react';

const ICONS = {
  error: AlertCircle,
  warning: AlertTriangle,
  success: CheckCircle2,
  info: Info,
};

export function Alert({ type = 'info', title, children, details }) {
  const Icon = ICONS[type] || Info;
  return (
    <div className={`alert alert-${type}`} role={type === 'error' ? 'alert' : 'status'}>
      <Icon size={18} aria-hidden="true" />
      <div style={{ flex: 1, minWidth: 0 }}>
        {title && <div style={{ fontWeight: 600, marginBottom: children || details?.length ? 4 : 0 }}>{title}</div>}
        {children}
        {Array.isArray(details) && details.length > 0 && (
          <ul style={{ margin: '6px 0 0 18px', padding: 0 }}>
            {details.map((d, i) => (
              <li key={i}>{typeof d === 'string' ? d : d.message || JSON.stringify(d)}</li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
