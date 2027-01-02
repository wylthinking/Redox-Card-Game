import {initializeTable} from './ui/table.ts';
import {initPreferences} from './preferences.ts';
import {initStartScene} from './start-scene.ts';

document.getElementById('boot-error')?.remove();
initPreferences();
initStartScene();
await initializeTable();
