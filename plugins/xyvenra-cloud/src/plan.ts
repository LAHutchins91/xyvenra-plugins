// Preserve the service's values and scope; null is unknown, never zero.
function labelUsage(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(labelUsage);
  if (!value || typeof value !== 'object') return value;
  const source = value as Record<string, unknown>;
  const result = Object.fromEntries(Object.entries(source).map(([key, item]) => [key, labelUsage(item)]));
  if (Object.hasOwn(source, 'used') && source.used === null) result.display = 'not available';
  return result;
}

export function formatPlan(data: unknown): unknown {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return data;
  const source = data as Record<string, unknown>;
  return { ...source, ...(Object.hasOwn(source, 'usage') ? { usage: labelUsage(source.usage) } : {}) };
}
