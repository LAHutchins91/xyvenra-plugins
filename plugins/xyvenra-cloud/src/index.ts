#!/usr/bin/env node
import { main } from './runtime.js';
import { cloudPlugin } from './plugin.js';

void main(cloudPlugin);
