import type { PluginDefinition } from './runtime.js';
import { registerDataTools } from './tools.js';

export const VERSION = '0.1.1';

export const dataPlugin: PluginDefinition = {
  product: 'data',
  name: 'xyvenra-data',
  version: VERSION,
  instructions: 'Xyvenra Data is a hosted database of projects, typed tables, JSON records and private files. Start with data_list_projects, then data_list_tables, and query with data_query_records (structured filters, no raw SQL). Confirm with the user before any delete tool. Respect Free plan refusals: tell the user rather than retrying. Never print the API key.',
  register: registerDataTools
};

