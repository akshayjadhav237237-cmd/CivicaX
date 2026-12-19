/**
 * GlassCard — the standard content card: a solid surface with a hairline border.
 * (Frosted glass is kept for floating layers only: navigation, dialogs, map controls.)
 * Uses CSS variables so it adapts to dark and light mode.
 * @param {'default'|'subtle'|'strong'|'interactive'} [variant]
 */
export function GlassCard({
  children,
  className = '',
  onClick,
  padding = 'p-5',
  variant = 'default',
  style = {},
  ...props
}) {
  const variantBg = {
    default: 'var(--bg-card)',
    subtle: 'var(--bg-card-subtle)',
    strong: 'var(--glass-bg-strong)',
    interactive: 'var(--bg-card)',
  };

  return (
    <div
      className={`glass-card ${padding} ${
        variant === 'interactive' || onClick
          ? 'cursor-pointer hover:border-blue-500/50 hover:shadow-md transition-all duration-200'
          : ''
      } ${className}`}
      onClick={onClick}
      style={{
        background: variantBg[variant] || 'var(--bg-card)',
        border: '1px solid var(--bg-card-border)',
        borderRadius: '16px',
        boxShadow: 'var(--shadow)',
        color: 'var(--text-primary)',
        ...style,
      }}
      {...props}
    >
      {children}
    </div>
  );
}
