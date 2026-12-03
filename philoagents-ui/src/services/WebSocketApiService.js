class WebSocketApiService {
  constructor() {
    // Initialize connection-related properties
    this.initializeConnectionProperties();
    
    // Set up WebSocket URL based on environment
    this.baseUrl = this.determineWebSocketBaseUrl();
  }

  initializeConnectionProperties() {
    this.socket = null;
    this.messageCallbacks = new Map();
    this.connected = false;
    this.connectionPromise = null;
    this.connectionTimeout = 30000;
    this.responseTimeout = 45000;
    this.responseTimer = null;
  }

  determineWebSocketBaseUrl() {
    // Check for build-time API_URL (Railway deployment)
    if (process.env.API_URL) {
      // Convert https:// to wss:// or http:// to ws://
      const apiUrl = process.env.API_URL;
      const wsUrl = apiUrl.replace(/^https:/, 'wss:').replace(/^http:/, 'ws:');
      console.log('Using configured WebSocket URL:', wsUrl);
      return wsUrl;
    }

    // Fallback to auto-detection for local dev
    const isHttps = window.location.protocol === 'https:';

    if (isHttps) {
      console.log('Using GitHub Codespaces');
      const currentHostname = window.location.hostname;
      return `wss://${currentHostname.replace('8080', '8000')}`;
    }

    return 'ws://localhost:8000';
  }

  connect() {
    if (this.connectionPromise) {
      return this.connectionPromise;
    }

    this.connectionPromise = new Promise((resolve, reject) => {
      const timeoutId = setTimeout(() => {
        if (this.socket) {
          this.socket.close();
        }
        this.connectionPromise = null;
        reject(new Error('WebSocket connection timeout'));
      }, this.connectionTimeout);

      this.socket = new WebSocket(`${this.baseUrl}/ws/chat`);
      
      this.socket.onopen = () => {
        console.log('WebSocket connection established');
        this.connected = true;
        clearTimeout(timeoutId);
        resolve();
      };

      this.socket.onmessage = this.handleMessage.bind(this);

      this.socket.onerror = (error) => {
        console.error('WebSocket error:', error);
        clearTimeout(timeoutId);
        this.connectionPromise = null;
        this.handleRequestError(new Error('Connessione alla chat interrotta.'));
        reject(error);
      };

      this.socket.onclose = () => {
        console.log('WebSocket connection closed');
        clearTimeout(timeoutId);
        this.connected = false;
        this.connectionPromise = null;
        const error = new Error('Connessione alla chat chiusa.');
        this.handleRequestError(error);
        reject(error);
      };
    });

    return this.connectionPromise;
  }

  handleMessage(event) {
    let data;
    try {
      data = JSON.parse(event.data);
    } catch (error) {
      this.handleRequestError(error);
      return;
    }

    if (data.error) {
      console.error('WebSocket error:', data.error);
      this.handleRequestError(new Error(data.error));
      return;
    }

    if (data.streaming === false || data.response !== undefined) {
      this.clearResponseTimer();
    }

    if (data.streaming !== undefined) {
      this.handleStreamingUpdate(data.streaming);
    }

    if (data.chunk) {
      this.triggerCallback('chunk', data.chunk);
    }

    if (data.response !== undefined) {
      this.triggerCallback('message', data.response);
    }

    if (data.game_event) {
      this.triggerCallback('gameEvent', data.game_event);
    }
  }

  handleStreamingUpdate(isStreaming) {
    const streamingCallback = this.messageCallbacks.get('streaming');
    if (streamingCallback) {
      streamingCallback(isStreaming);
    }
  }

  triggerCallback(type, data) {
    const callback = this.messageCallbacks.get(type);
    if (callback) {
      callback(data);
    }
  }

  async sendMessage(philosopher, message, callbacks = {}) {
    try {
      if (!this.connected) {
        await this.connect();
      }

      this.registerCallbacks(callbacks);
      this.responseTimer = setTimeout(() => {
        this.handleRequestError(new Error('La chat non ha risposto in tempo.'));
      }, this.responseTimeout);

      this.socket.send(JSON.stringify({
        message: message,
        philosopher_id: philosopher.id
      }));
    } catch (error) {
      console.error('Error sending message via WebSocket:', error);
      this.clearResponseTimer();
      throw error;
    }
  }

  registerCallbacks(callbacks) {
    this.messageCallbacks.clear();

    if (callbacks.onError) {
      this.messageCallbacks.set('error', callbacks.onError);
    }

    if (callbacks.onMessage) {
      this.messageCallbacks.set('message', callbacks.onMessage);
    }

    if (callbacks.onStreamingStart) {
      this.messageCallbacks.set('streaming', (isStreaming) => {
        if (isStreaming) {
          callbacks.onStreamingStart();
        } else if (callbacks.onStreamingEnd) {
          callbacks.onStreamingEnd();
        }
      });
    }

    if (callbacks.onChunk) {
      this.messageCallbacks.set('chunk', callbacks.onChunk);
    }

    if (callbacks.onGameEvent) {
      this.messageCallbacks.set('gameEvent', callbacks.onGameEvent);
    }
  }

  clearResponseTimer() {
    clearTimeout(this.responseTimer);
    this.responseTimer = null;
  }

  handleRequestError(error) {
    if (this.responseTimer === null) return;
    this.clearResponseTimer();
    this.triggerCallback('error', error);
  }

  disconnect() {
    this.clearResponseTimer();
    if (this.socket) {
      this.socket.close();
      this.connected = false;
      this.connectionPromise = null;
      this.messageCallbacks.clear();
    }
  }
}

export default new WebSocketApiService();
