import {dispatchIntent, deserializeGameState, serializeGameState} from './engine.js';

export class LocalTransport {
  dispatch(state, intent) {
    return dispatchIntent(state, intent);
  }

  serialize(state) {
    return serializeGameState(state);
  }

  deserialize(payload) {
    return deserializeGameState(payload);
  }
}

export class WebSocketTransport {
  constructor() {
    throw new Error('WebSocket transport is reserved for the multiplayer implementation.');
  }
}

export const localTransport = new LocalTransport();
