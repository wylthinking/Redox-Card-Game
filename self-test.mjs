// Backwards-compatible test command. The only suite is the TypeScript source.
import {tsImport} from 'tsx/esm/api';
await tsImport('./src/shared/self-test.ts',import.meta.url);
