import type { PluginDefinition } from './runtime.js';
import { registerCloudTools } from './tools.js';

export const VERSION = '0.1.1';

export const cloudPlugin: PluginDefinition = {
  product: 'cloud',
  name: 'xyvenra-cloud',
  version: VERSION,
  instructions: 'Xyvenra Cloud hosts static sites at https://xyvenra.com/sites/<slug>. Find sites with cloud_list_sites, create one with cloud_create_site, publish a self-contained HTML page (180 KB max) with cloud_deploy, confirm with cloud_status, and manage env vars with cloud_env_*. Cloud has no server runtime. Respect Free plan refusals: tell the user rather than retrying. Never print the API key.',
  register: registerCloudTools
};

