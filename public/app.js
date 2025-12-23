/**
 * Async Standup Manager - Frontend Application
 * 
 * Handles:
 * - WebSocket connection for real-time updates
 * - Team member management
 * - Update submission (text and voice)
 * - UI state management
 */

class StandupApp {
  constructor() {
    // State
    this.currentMember = null;
    this.teamMembers = [];
    this.updates = [];
    this.state = null;
    this.ws = null;
    this.recognition = null;
    this.isRecording = false;

    // DOM Elements
    this.elements = {
      // Join panel
      joinPanel: document.getElementById('joinPanel'),
      joinForm: document.getElementById('joinForm'),
      nameInput: document.getElementById('nameInput'),
      
      // Dashboard
      dashboard: document.getElementById('dashboard'),
      teamList: document.getElementById('teamList'),
      teamCount: document.getElementById('teamCount'),
      currentDate: document.getElementById('currentDate'),
      
      // Update form
      updateForm: document.getElementById('updateForm'),
      updateInput: document.getElementById('updateInput'),
      voiceBtn: document.getElementById('voiceBtn'),
      voiceStatus: document.getElementById('voiceStatus'),
      submitBtn: document.getElementById('submitBtn'),
      
      // Submitted view
      submittedView: document.getElementById('submittedView'),
      submittedContent: document.getElementById('submittedContent'),
      editBtn: document.getElementById('editBtn'),
      
      // Digest
      digestContent: document.getElementById('digestContent'),
      blockersSection: document.getElementById('blockersSection'),
      blockersList: document.getElementById('blockersList'),
      
      // Updates feed
      updatesFeed: document.getElementById('updatesFeed'),
      
      // Status
      connectionStatus: document.getElementById('connectionStatus'),
      
      // Toast
      toastContainer: document.getElementById('toastContainer')
    };

    this.init();
  }

  /**
   * Initialize the application
   */
  init() {
    // Set current date
    this.elements.currentDate.textContent = new Date().toLocaleDateString('en-US', {
      weekday: 'long',
      month: 'long',
      day: 'numeric'
    });

    // Check for saved member
    const savedMember = localStorage.getItem('standupMember');
    if (savedMember) {
      this.currentMember = JSON.parse(savedMember);
      this.showDashboard();
      this.connectWebSocket();
      this.loadInitialData();
    }

    // Setup event listeners
    this.setupEventListeners();
    
    // Setup speech recognition
    this.setupSpeechRecognition();
  }

  /**
   * Setup event listeners
   */
  setupEventListeners() {
    // Join form
    this.elements.joinForm.addEventListener('submit', (e) => {
      e.preventDefault();
      this.handleJoin();
    });

    // Update form
    this.elements.updateForm.addEventListener('submit', (e) => {
      e.preventDefault();
      this.handleSubmitUpdate();
    });

    // Voice button
    this.elements.voiceBtn.addEventListener('click', () => {
      this.toggleVoiceRecording();
    });

    // Edit button
    this.elements.editBtn.addEventListener('click', () => {
      this.showUpdateForm();
    });
  }

  /**
   * Setup Web Speech API for voice input
   */
  setupSpeechRecognition() {
    if (!('webkitSpeechRecognition' in window) && !('SpeechRecognition' in window)) {
      this.elements.voiceBtn.style.display = 'none';
      console.log('Speech recognition not supported');
      return;
    }

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    this.recognition = new SpeechRecognition();
    this.recognition.continuous = true;
    this.recognition.interimResults = true;
    this.recognition.lang = 'en-US';

    this.recognition.onresult = (event) => {
      let finalTranscript = '';
      let interimTranscript = '';

      for (let i = event.resultIndex; i < event.results.length; i++) {
        const transcript = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          finalTranscript += transcript;
        } else {
          interimTranscript += transcript;
        }
      }

      if (finalTranscript) {
        const current = this.elements.updateInput.value;
        this.elements.updateInput.value = current + (current ? ' ' : '') + finalTranscript;
      }
    };

    this.recognition.onerror = (event) => {
      console.error('Speech recognition error:', event.error);
      this.stopVoiceRecording();
      this.showToast('Voice recognition error. Please try again.', 'error');
    };

    this.recognition.onend = () => {
      if (this.isRecording) {
        this.stopVoiceRecording();
      }
    };
  }

  /**
   * Toggle voice recording
   */
  toggleVoiceRecording() {
    if (this.isRecording) {
      this.stopVoiceRecording();
    } else {
      this.startVoiceRecording();
    }
  }

  /**
   * Start voice recording
   */
  startVoiceRecording() {
    if (!this.recognition) return;
    
    this.isRecording = true;
    this.elements.voiceBtn.classList.add('recording');
    this.elements.voiceStatus.classList.remove('hidden');
    this.recognition.start();
  }

  /**
   * Stop voice recording
   */
  stopVoiceRecording() {
    if (!this.recognition) return;
    
    this.isRecording = false;
    this.elements.voiceBtn.classList.remove('recording');
    this.elements.voiceStatus.classList.add('hidden');
    this.recognition.stop();
  }

  /**
   * Connect to WebSocket for real-time updates
   */
  connectWebSocket() {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;
    
    this.ws = new WebSocket(wsUrl);

    this.ws.onopen = () => {
      this.updateConnectionStatus('connected');
    };

    this.ws.onclose = () => {
      this.updateConnectionStatus('disconnected');
      // Attempt to reconnect after 3 seconds
      setTimeout(() => this.connectWebSocket(), 3000);
    };

    this.ws.onerror = (error) => {
      console.error('WebSocket error:', error);
      this.updateConnectionStatus('disconnected');
    };

    this.ws.onmessage = (event) => {
      try {
        const message = JSON.parse(event.data);
        this.handleWebSocketMessage(message);
      } catch (e) {
        console.error('Failed to parse WebSocket message:', e);
      }
    };
  }

  /**
   * Handle WebSocket messages
   */
  handleWebSocketMessage(message) {
    console.log('WS message:', message);

    switch (message.type) {
      case 'state_sync':
        this.updateState(message.payload);
        break;
      case 'member_joined':
        this.handleMemberJoined(message.payload);
        break;
      case 'update_submitted':
        this.handleUpdateSubmitted(message.payload);
        break;
      case 'standup_started':
        this.showToast('Daily standup has started!', 'success');
        break;
      case 'digest_ready':
        this.handleDigestReady(message.payload);
        break;
      case 'reminder_sent':
        this.showToast('Reminder sent to pending members', 'success');
        break;
    }
  }

  /**
   * Update connection status indicator
   */
  updateConnectionStatus(status) {
    const statusEl = this.elements.connectionStatus;
    const dot = statusEl.querySelector('.status-dot');
    const text = statusEl.querySelector('.status-text');
    
    dot.className = 'status-dot ' + status;
    
    switch (status) {
      case 'connected':
        text.textContent = 'Connected';
        break;
      case 'disconnected':
        text.textContent = 'Disconnected';
        break;
      default:
        text.textContent = 'Connecting...';
    }
  }

  /**
   * Load initial data from API
   */
  async loadInitialData() {
    try {
      const response = await fetch('/api/status');
      const result = await response.json();
      
      if (result.success) {
        this.updateState(result.data);
      }
    } catch (error) {
      console.error('Failed to load initial data:', error);
    }
  }

  /**
   * Update state from server
   */
  updateState(state) {
    this.state = state;
    this.teamMembers = state.teamMembers || [];
    this.updates = state.updates || [];
    
    this.renderTeamList();
    this.renderUpdatesFeed();
    this.renderDigest();
    
    // Check if current member has submitted
    if (this.currentMember && state.submittedIds?.includes(this.currentMember.id)) {
      const myUpdate = this.updates.find(u => u.memberId === this.currentMember.id);
      if (myUpdate) {
        this.showSubmittedView(myUpdate.content);
      }
    }
  }

  /**
   * Handle join team
   */
  async handleJoin() {
    const name = this.elements.nameInput.value.trim();
    if (!name) return;

    try {
      const response = await fetch('/api/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name })
      });

      const result = await response.json();
      
      if (result.success) {
        this.currentMember = result.data;
        localStorage.setItem('standupMember', JSON.stringify(this.currentMember));
        this.showDashboard();
        this.connectWebSocket();
        this.loadInitialData();
        this.showToast(`Welcome, ${name}!`, 'success');
      } else {
        this.showToast(result.error || 'Failed to join', 'error');
      }
    } catch (error) {
      console.error('Join error:', error);
      this.showToast('Failed to join team', 'error');
    }
  }

  /**
   * Handle submit update
   */
  async handleSubmitUpdate() {
    const content = this.elements.updateInput.value.trim();
    if (!content || !this.currentMember) return;

    this.elements.submitBtn.disabled = true;
    this.elements.submitBtn.innerHTML = '<span>Submitting...</span>';

    try {
      const response = await fetch('/api/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          memberId: this.currentMember.id,
          content
        })
      });

      const result = await response.json();
      
      if (result.success) {
        this.showSubmittedView(content);
        this.showToast('Update submitted successfully!', 'success');
      } else {
        this.showToast(result.error || 'Failed to submit', 'error');
      }
    } catch (error) {
      console.error('Submit error:', error);
      this.showToast('Failed to submit update', 'error');
    } finally {
      this.elements.submitBtn.disabled = false;
      this.elements.submitBtn.innerHTML = '<span>Submit Update</span>';
    }
  }

  /**
   * Handle member joined event
   */
  handleMemberJoined(member) {
    if (!this.teamMembers.find(m => m.id === member.id)) {
      this.teamMembers.push(member);
      this.renderTeamList();
    }
  }

  /**
   * Handle update submitted event
   */
  handleUpdateSubmitted(update) {
    const existingIndex = this.updates.findIndex(u => u.memberId === update.memberId);
    if (existingIndex >= 0) {
      this.updates[existingIndex] = update;
    } else {
      this.updates.push(update);
    }
    
    if (this.state) {
      if (!this.state.submittedIds.includes(update.memberId)) {
        this.state.submittedIds.push(update.memberId);
      }
      this.state.pendingIds = this.state.pendingIds.filter(id => id !== update.memberId);
    }
    
    this.renderTeamList();
    this.renderUpdatesFeed();
  }

  /**
   * Handle digest ready event
   */
  handleDigestReady(data) {
    if (this.state) {
      this.state.digest = data.digest;
      this.state.blockers = data.blockers;
    }
    this.renderDigest();
    this.showToast('AI digest is ready!', 'success');
  }

  /**
   * Show dashboard, hide join panel
   */
  showDashboard() {
    this.elements.joinPanel.classList.add('hidden');
    this.elements.dashboard.classList.remove('hidden');
  }

  /**
   * Show update form, hide submitted view
   */
  showUpdateForm() {
    this.elements.updateForm.classList.remove('hidden');
    this.elements.submittedView.classList.add('hidden');
  }

  /**
   * Show submitted view with content
   */
  showSubmittedView(content) {
    this.elements.updateForm.classList.add('hidden');
    this.elements.submittedView.classList.remove('hidden');
    this.elements.submittedContent.textContent = content;
  }

  /**
   * Render team list
   */
  renderTeamList() {
    const submittedIds = this.state?.submittedIds || [];
    
    if (this.teamMembers.length === 0) {
      this.elements.teamList.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">👥</div>
          <p>No team members yet</p>
        </div>
      `;
      this.elements.teamCount.textContent = '0 members';
      return;
    }

    const html = this.teamMembers.map(member => {
      const hasSubmitted = submittedIds.includes(member.id);
      const statusClass = hasSubmitted ? 'status-submitted' : 'status-pending';
      const statusIcon = hasSubmitted ? '✅' : '⏳';
      const statusText = hasSubmitted ? 'Submitted' : 'Pending';
      const initial = member.name.charAt(0).toUpperCase();
      
      return `
        <div class="team-member ${statusClass}">
          <div class="member-avatar">${initial}</div>
          <div class="member-info">
            <div class="member-name">${this.escapeHtml(member.name)}</div>
            <div class="member-status">${statusText}</div>
          </div>
          <span class="status-icon">${statusIcon}</span>
        </div>
      `;
    }).join('');

    this.elements.teamList.innerHTML = html;
    this.elements.teamCount.textContent = `${this.teamMembers.length} member${this.teamMembers.length !== 1 ? 's' : ''}`;
  }

  /**
   * Render updates feed
   */
  renderUpdatesFeed() {
    if (this.updates.length === 0) {
      this.elements.updatesFeed.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">📭</div>
          <p>No updates yet. Be the first to share!</p>
        </div>
      `;
      return;
    }

    const html = this.updates.map(update => {
      const initial = update.memberName.charAt(0).toUpperCase();
      const time = new Date(update.submittedAt).toLocaleTimeString('en-US', {
        hour: 'numeric',
        minute: '2-digit'
      });
      
      return `
        <div class="update-card">
          <div class="update-header">
            <div class="update-avatar">${initial}</div>
            <div class="update-meta">
              <div class="update-name">${this.escapeHtml(update.memberName)}</div>
              <div class="update-time">${time}</div>
            </div>
          </div>
          <div class="update-text">${this.escapeHtml(update.content)}</div>
        </div>
      `;
    }).join('');

    this.elements.updatesFeed.innerHTML = html;
  }

  /**
   * Render AI digest
   */
  renderDigest() {
    const digest = this.state?.digest;
    const blockers = this.state?.blockers || [];

    if (!digest) {
      this.elements.digestContent.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">⏳</div>
          <p>The AI digest will appear here once the standup is complete.</p>
        </div>
      `;
      this.elements.blockersSection.classList.add('hidden');
      return;
    }

    this.elements.digestContent.innerHTML = `
      <div class="digest-text">${this.escapeHtml(digest)}</div>
    `;

    if (blockers.length > 0) {
      this.elements.blockersSection.classList.remove('hidden');
      this.elements.blockersList.innerHTML = blockers
        .map(b => `<li>${this.escapeHtml(b)}</li>`)
        .join('');
    } else {
      this.elements.blockersSection.classList.add('hidden');
    }
  }

  /**
   * Show toast notification
   */
  showToast(message, type = 'success') {
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.innerHTML = `
      <span class="toast-icon">${type === 'success' ? '✓' : '✕'}</span>
      <span class="toast-message">${this.escapeHtml(message)}</span>
    `;
    
    this.elements.toastContainer.appendChild(toast);
    
    setTimeout(() => {
      toast.style.animation = 'slideIn 0.3s ease reverse';
      setTimeout(() => toast.remove(), 300);
    }, 3000);
  }

  /**
   * Escape HTML to prevent XSS
   */
  escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }
}

// Initialize app when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
  window.app = new StandupApp();
});
