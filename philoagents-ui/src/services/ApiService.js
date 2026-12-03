class ApiService {
  constructor() {
    // Check for build-time API_URL (Cloudflare/Railway deployment)
    if (typeof process !== 'undefined' && process.env && process.env.API_URL) {
      this.apiUrl = process.env.API_URL;
      console.log('Using configured API URL:', this.apiUrl);
    } else {
      // Fallback to auto-detection for local dev
      const isHttps = window.location.protocol === 'https:';

      if (isHttps) {
        console.log('Using GitHub Codespaces');
        const currentHostname = window.location.hostname;
        this.apiUrl = `https://${currentHostname.replace('8080', '8000')}`;
      } else {
        this.apiUrl = 'http://localhost:8000';
      }
    }
  }

  async request(endpoint, method, data) {
    const url = `${this.apiUrl}${endpoint}`;
    const options = {
      method,
      signal: AbortSignal.timeout(45000),
      headers: {
        'Content-Type': 'application/json',
      },
      body: data ? JSON.stringify(data) : undefined,
    };

    const response = await fetch(url, options);
    
    if (!response.ok) {
      throw new Error(`API error: ${response.status} ${response.statusText}`);
    }
    
    return response.json();
  }

  async sendMessage(philosopher, message) {
    try {
      const data = await this.request('/chat', 'POST', {
        message,
        philosopher_id: philosopher.id
      });
      
      return data.response;
    } catch (error) {
      console.error('Error sending message to API:', error);
      return this.getFallbackResponse(philosopher);
    }
  }

  getFallbackResponse(philosopher) {
    return `${philosopher.name || 'Il personaggio'} non riesce a rispondere. Riprova tra poco.`;
  }

  async resetMemory() {
    try {
      const response = await fetch(`${this.apiUrl}/reset-memory`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        }
      });
      
      if (!response.ok) {
        throw new Error('Failed to reset memory');
      }
      
      return await response.json();
    } catch (error) {
      console.error('Error resetting memory:', error);
      throw error;
    }
  }
  async checkHealth() {
    try {
      const response = await fetch(`${this.apiUrl}/health`, {
        method: 'GET',
        signal: AbortSignal.timeout(3000)
      });
      return response.ok;
    } catch (error) {
      return false;
    }
  }
}

export default new ApiService();
