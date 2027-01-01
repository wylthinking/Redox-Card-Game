import {initializeTable} from './ui/table.ts';
import {initPreferences} from './preferences.ts';
import {initStartScene} from './start-scene.ts';

initPreferences();
initStartScene();
await initializeTable();
