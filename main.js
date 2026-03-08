/**
 * Bầu Cua Premium
 */

class BauCuaGame {
    // Cấu hình & Dữ liệu
    static SYMBOLS = {
        gourd: { id: 'gourd', label: 'BẦU', icon: '🏺' },
        crab: { id: 'crab', label: 'CUA', icon: '🦀' },
        fish: { id: 'fish', label: 'CÁ', icon: '🐟' },
        chicken: { id: 'chicken', label: 'GÀ', icon: '🐔' },
        shrimp: { id: 'shrimp', label: 'TÔM', icon: '🦐' },
        deer: { id: 'deer', label: 'NAI', icon: '🦌' },
    };

    static SYMBOL_LIST = Object.keys(BauCuaGame.SYMBOLS);

    static DEFAULT_STATE = {
        balance: 1000,
        currentBets: { gourd: 0, crab: 0, fish: 0, chicken: 0, shrimp: 0, deer: 0 },
        lastBets: null,
        selectedChip: 10,
        isRolling: false,
        isLidOpen: true,
        history: [],
        soundEnabled: true,
    };

    // Constructor
    constructor() {
        this.state = this._loadState();
        this.displayedBalance = this.state.balance;
        this.balanceAnimFrame = null;
        this.toastTimeout = null;
        this.saveTimer = null;

        this._cacheDOM();
        this._initAudioContext();
        this._bindEvents();
        this._initUI();
    }

    // Giao diện & Hiệu ứng (UI/UX)

    _cacheDOM() {
        this.el = {
            balance: document.getElementById('balance'),
            plateWrapper: document.querySelector('.plate-wrapper'),
            lid: document.getElementById('lid'),
            dice: [
                document.getElementById('dice-1'),
                document.getElementById('dice-2'),
                document.getElementById('dice-3'),
            ],
            btnRoll: document.getElementById('btn-roll'),
            btnOpen: document.getElementById('btn-open'),
            btnClear: document.getElementById('btn-clear-bets'),
            btnRebet: document.getElementById('btn-rebet'),
            btnDouble: document.getElementById('btn-double'),
            btnSound: document.getElementById('btn-sound'),
            btnGuide: document.getElementById('btn-guide'),
            btnCloseGuide: document.getElementById('btn-close-guide'),
            guideModal: document.getElementById('guide-modal'),
            btnReset: document.getElementById('btn-reset'),
            btnCloseOverlay: document.getElementById('btn-close-overlay'),
            chips: document.querySelectorAll('.chip'),
            betItems: document.querySelectorAll('.bet-item'),
            history: document.getElementById('history-items'),
            overlay: document.getElementById('game-overlay'),
            overlayContent: document.getElementById('overlay-content'),
            resultText: document.getElementById('result-text'),
            resultDetails: document.getElementById('result-details'),
            toast: document.getElementById('toast-msg'),
            gameStatus: document.getElementById('game-status'),
        };
    }

    _initUI() {
        this._updateUI();
        this._updateSoundButton();
        this._renderHistory();

        // Lid starts open
        this.el.lid.classList.add('open');

        // Restore chip selection
        this.el.chips.forEach(c => {
            c.classList.toggle('active', parseInt(c.dataset.value) === this.state.selectedChip);
        });

        // Game Over check on load (e.g. after refresh with 0 balance and no bets)
        if (this.state.balance === 0 && this._getTotalBets() === 0) {
            setTimeout(() => {
                this._showOverlay('GAME OVER', 'Bạn đã hết tiền! 💸', 'gameover');
                this.el.btnReset.classList.remove('hidden');
                this.el.btnCloseOverlay.classList.add('hidden');
            }, 500);
        }
    }

    // Hệ thống âm thanh (Casino Vibes)
    _initAudioContext() {
        this._AudioCtxClass = window.AudioContext || window.webkitAudioContext;
        this.audioCtx = null;
    }

    _ensureAudio() {
        if (!this.audioCtx) {
            this.audioCtx = new this._AudioCtxClass();
        }
        if (this.audioCtx.state === 'suspended') {
            this.audioCtx.resume();
        }
    }

    _playTone(freq, type, duration, vol = 0.1) {
        if (!this.audioCtx || !this.state.soundEnabled) return;
        const t = this.audioCtx.currentTime;
        const osc = this.audioCtx.createOscillator();
        const gain = this.audioCtx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(vol, t);
        gain.gain.exponentialRampToValueAtTime(0.01, t + duration);
        osc.connect(gain);
        gain.connect(this.audioCtx.destination);
        osc.start(t);
        osc.stop(t + duration);
    }

    _playClick() { this._playTone(800, 'sine', 0.1, 0.05); }
    _playBetPlace() {
        this._playTone(300, 'triangle', 0.15, 0.08);
        setTimeout(() => this._playTone(250, 'sine', 0.1, 0.04), 50);
    }
    _playWin() {
        this._playTone(523.25, 'triangle', 0.1, 0.1);
        setTimeout(() => this._playTone(659.25, 'triangle', 0.1, 0.1), 100);
        setTimeout(() => this._playTone(783.99, 'triangle', 0.3, 0.15), 200);
    }
    _playBigWin() {
        this._playTone(523.25, 'triangle', 0.15, 0.15);
        setTimeout(() => this._playTone(659.25, 'triangle', 0.15, 0.15), 120);
        setTimeout(() => this._playTone(783.99, 'triangle', 0.15, 0.15), 240);
        setTimeout(() => this._playTone(1046.5, 'triangle', 0.4, 0.2), 360);
        setTimeout(() => this._playTone(1318.5, 'triangle', 0.5, 0.2), 500);
    }
    _playLose() { this._playTone(200, 'sawtooth', 0.4, 0.1); }
    _playShake() {
        let count = 0;
        const interval = setInterval(() => {
            this._playTone(100 + Math.random() * 300, 'square', 0.05, 0.05);
            if (++count > 12) clearInterval(interval);
        }, 100);
    }

    // Logic xử lý trò chơi
    _bindEvents() {
        // First-click audio unlock
        document.body.addEventListener('click', () => this._ensureAudio(), { once: true });

        // Chip selection
        this.el.chips.forEach(chip => {
            chip.addEventListener('click', () => this._selectChip(chip));
        });

        // Bet placement — click + keyboard (Enter / Space)
        this.el.betItems.forEach(item => {
            item.addEventListener('click', () => this._placeBet(item));
            item.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    this._placeBet(item);
                }
            });
        });

        // Action buttons
        this.el.btnClear.addEventListener('click', () => this._clearBets());
        this.el.btnRebet.addEventListener('click', () => this._rebet());
        this.el.btnDouble.addEventListener('click', () => this._doubleBets());
        this.el.btnRoll.addEventListener('click', () => this._startRoll());
        this.el.btnOpen.addEventListener('click', () => this._openLid());
        this.el.btnCloseOverlay.addEventListener('click', () => { this._playClick(); this._closeOverlay(); });
        this.el.btnReset.addEventListener('click', () => { this._playClick(); this._resetGame(); this._closeOverlay(); });
        this.el.btnSound.addEventListener('click', () => this._toggleSound());
        this.el.btnGuide.addEventListener('click', () => this._openGuide());
        this.el.btnCloseGuide.addEventListener('click', () => this._closeGuide());
    }

    _openGuide() {
        this._playClick();
        this.el.guideModal.classList.remove('hidden');
    }

    _closeGuide() {
        this._playClick();
        this.el.guideModal.classList.add('hidden');
    }

    // (Các hàm bổ trợ logic)
    _getTotalBets() {
        return Object.values(this.state.currentBets).reduce((a, b) => a + b, 0);
    }

    /** Returns true if the player can interact (not rolling, lid is open) */
    _canInteract() {
        return !this.state.isRolling && this.state.isLidOpen;
    }

    _setStatus(msg) {
        if (this.el.gameStatus) {
            this.el.gameStatus.innerText = msg;
        }
    }

    // (Hành động cược)
    _selectChip(chipEl) {
        this._ensureAudio();
        this._playClick();
        this.el.chips.forEach(c => c.classList.remove('active'));
        chipEl.classList.add('active');
        this.state.selectedChip = parseInt(chipEl.dataset.value);
        this._saveState();
    }

    _placeBet(itemEl) {
        this._ensureAudio();
        if (!this._canInteract()) return;

        const betId = itemEl.dataset.id;

        // Guard: validate that betId exists in our state
        if (!(betId in this.state.currentBets)) return;

        if (this.state.balance >= this.state.selectedChip) {
            this.state.balance -= this.state.selectedChip;
            this.state.currentBets[betId] += this.state.selectedChip;
            this._updateUI();
            this._playBetPlace();

            if (this.state.balance === 0) {
                this._showToast('Tất tay! 🔥');
            }

            // Visual feedback
            itemEl.classList.add('active');
            setTimeout(() => itemEl.classList.remove('active'), 200);

            const label = BauCuaGame.SYMBOLS[betId].label;
            this._setStatus(`Đã cược ${this.state.selectedChip}$ vào ${label}`);
        } else {
            this._showToast('Không đủ số dư!');
            this._setStatus('Số dư không đủ!');
        }
    }

    _clearBets() {
        this._ensureAudio();
        if (!this._canInteract()) return;
        this._playClick();

        const totalBets = this._getTotalBets();
        if (totalBets === 0) return; // nothing to clear

        this.state.balance += totalBets;
        BauCuaGame.SYMBOL_LIST.forEach(id => this.state.currentBets[id] = 0);
        this._updateUI();
        this._setStatus('Đã xóa tất cả cược');
    }

    _rebet() {
        this._ensureAudio();
        if (!this._canInteract()) return;

        if (!this.state.lastBets) {
            this._showToast('Chưa có dữ liệu ván trước!');
            return;
        }
        this._playClick();

        const totalNeeded = Object.values(this.state.lastBets).reduce((a, b) => a + b, 0);
        const totalCurrent = this._getTotalBets();
        const tempBalance = this.state.balance + totalCurrent;

        if (tempBalance >= totalNeeded) {
            this.state.balance = tempBalance - totalNeeded;
            Object.keys(this.state.lastBets).forEach(id => {
                this.state.currentBets[id] = this.state.lastBets[id];
            });
            this._updateUI();

            if (this.state.balance === 0) {
                this._showToast('Tất tay! 🔥');
            }
        } else {
            this._showToast('Không đủ số dư để cược lại!');
        }
    }

    _doubleBets() {
        this._ensureAudio();
        if (!this._canInteract()) return;

        const totalCurrent = this._getTotalBets();
        if (totalCurrent === 0) {
            this._showToast('Chưa có cược để nhân đôi!');
            return;
        }

        if (this.state.balance >= totalCurrent) {
            this._playClick();
            this.state.balance -= totalCurrent;
            BauCuaGame.SYMBOL_LIST.forEach(id => this.state.currentBets[id] *= 2);
            this._updateUI();

            if (this.state.balance === 0) {
                this._showToast('Tất tay! 🔥');
            }

            this.el.betItems.forEach(item => {
                if (this.state.currentBets[item.dataset.id] > 0) {
                    item.classList.add('active');
                    setTimeout(() => item.classList.remove('active'), 200);
                }
            });
        } else {
            this._showToast('Không đủ số dư để nhân đôi cược!');
        }
    }

    // (Luồng xử lý chính: Xóc -> Mở -> Tính toán)
    _startRoll() {
        this._ensureAudio();
        if (this.state.isRolling) return;

        if (this._getTotalBets() === 0) {
            this._showToast('Vui lòng đặt cược trước!');
            return;
        }

        // Save current bets for Re-bet
        this.state.lastBets = { ...this.state.currentBets };

        this.state.isRolling = true;
        this.state.isLidOpen = false;
        this.el.lid.classList.remove('open');
        this._playShake();

        // Clear previous winner highlights
        this.el.betItems.forEach(item => item.classList.remove('winner'));

        // Lock all controls during shake
        this._lockBetting(true);
        this.el.plateWrapper.classList.add('shake');
        this._setControlsDisabled(true);

        setTimeout(() => {
            this.el.plateWrapper.classList.remove('shake');
            this.state.isRolling = false;
            this.el.btnOpen.disabled = false;
            this.el.btnOpen.classList.add('pulse-active');
            this._setStatus('Xóc xong! Mời mở bát');
        }, 1500);

        this._setStatus('Đang xóc... 🎲');
    }

    _openLid() {
        this._ensureAudio();
        if (this.state.isRolling || this.state.isLidOpen) return;

        // Generate 3 random results
        const results = Array.from({ length: 3 }, () =>
            BauCuaGame.SYMBOL_LIST[Math.floor(Math.random() * BauCuaGame.SYMBOL_LIST.length)]
        );

        // Update Dice UI with reveal animation
        results.forEach((res, i) => {
            this.el.dice[i].innerHTML = BauCuaGame.SYMBOLS[res].icon;
            this.el.dice[i].classList.remove('reveal');
            void this.el.dice[i].offsetWidth; // force reflow for re-trigger
            this.el.dice[i].classList.add('reveal');
        });

        this.el.lid.classList.add('open');
        this.state.isLidOpen = true;
        this.el.btnOpen.disabled = true;
        this.el.btnOpen.classList.remove('pulse-active');
        this._setControlsDisabled(false);

        this._lockBetting(false);
        this._calculateResults(results);
        this._updateHistory(results);
        this._setStatus('Kết quả đã rõ!');
    }

    /**
     * ──────────────────────────────────────────────────────────
     *  Incorrect profit/loss display
     * ──────────────────────────────────────────────────────────
     */
    _calculateResults(results) {
        const totalBets = this._getTotalBets();

        // Count occurrences of each symbol
        const counts = {};
        results.forEach(res => counts[res] = (counts[res] || 0) + 1);

        // Calculate payouts
        let totalReturn = 0;
        let isBigWin = false;

        for (const [id, bet] of Object.entries(this.state.currentBets)) {
            if (bet > 0 && counts[id]) {
                // Highlight winning cell
                const winnerEl = document.querySelector(`.bet-item[data-id="${id}"]`);
                if (winnerEl) winnerEl.classList.add('winner');

                // Payout rule: bet returned + bet × number of appearances
                totalReturn += bet + bet * counts[id];

                if (counts[id] === 3) isBigWin = true;
            }
        }

        this.state.balance += totalReturn;

        // ★ NET result (bets were already deducted when placed)
        const netResult = totalReturn - totalBets;

        // Show feedback after a short delay for dramatic effect
        setTimeout(() => {
            if (netResult > 0) {
                if (isBigWin) {
                    this._playBigWin();
                    this._createFireworks();
                    this._createCoinShower();
                    this._showOverlay('🎆 JACKPOT - THẮNG LỚN!', `Thắng ròng: +${netResult}$`, 'bigwin');
                } else {
                    this._playWin();
                    this._createCoinShower();
                    this._showOverlay('THẮNG!', `Thắng ròng: +${netResult}$`, 'win');
                }
            } else if (netResult === 0) {
                // Draw — player broke even
                this._playClick();
                this._showOverlay('HÒA!', 'Huề vốn ±0$', 'win');
            } else {
                this._playLose();
                this._showOverlay('THUA!', `Mất: ${netResult}$`, 'lose');
            }

            // Clear bets for next round
            BauCuaGame.SYMBOL_LIST.forEach(id => this.state.currentBets[id] = 0);
            this._updateUI();
            this._checkGameOver();
        }, 800);
    }

    _checkGameOver() {
        if (this.state.balance === 0) {
            setTimeout(() => {
                this._showOverlay('GAME OVER', 'Bạn đã hết tiền! 💸', 'gameover');
                this.el.btnReset.classList.remove('hidden');
                this.el.btnCloseOverlay.classList.add('hidden');
            }, 2000);
        }
    }

    _resetGame() {
        this.state.balance = 1000;
        this.state.currentBets = { gourd: 0, crab: 0, fish: 0, chicken: 0, shrimp: 0, deer: 0 };
        this.state.lastBets = null;
        this.state.history = [];
        this.state.isRolling = false;
        this.state.isLidOpen = true;

        this.el.history.innerHTML = '';
        this.el.betItems.forEach(item => item.classList.remove('winner'));
        this.el.dice.forEach(d => { d.innerHTML = '?'; d.classList.remove('reveal'); });
        this.el.lid.classList.add('open');

        this._lockBetting(false);
        this._setControlsDisabled(false);
        this._updateUI();
        this._saveState();
    }

    // Giao diện & Hiệu ứng (UI/UX)

    _lockBetting(locked) {
        this.el.betItems.forEach(item => {
            item.classList.toggle('locked', locked);
        });
    }

    /** Enable/disable all action buttons at once */
    _setControlsDisabled(disabled) {
        this.el.btnRoll.disabled = disabled;
        this.el.btnClear.disabled = disabled;
        this.el.btnRebet.disabled = disabled;
        this.el.btnDouble.disabled = disabled;
    }

    _updateUI() {
        this._animateBalance(this.state.balance);

        // Update bet value labels
        BauCuaGame.SYMBOL_LIST.forEach(id => {
            const betEl = document.getElementById(`bet-${id}`);
            if (betEl) betEl.innerText = this.state.currentBets[id];
        });

        this._saveState();
    }

    _animateBalance(target) {
        if (this.balanceAnimFrame) cancelAnimationFrame(this.balanceAnimFrame);

        const start = this.displayedBalance;
        const diff = target - start;
        if (diff === 0) {
            this.el.balance.innerText = target.toLocaleString();
            return;
        }

        const duration = 400;
        const startTime = performance.now();

        const step = (currentTime) => {
            const elapsed = currentTime - startTime;
            const progress = Math.min(elapsed / duration, 1);
            // Ease-out cubic
            const eased = 1 - Math.pow(1 - progress, 3);
            const current = Math.round(start + diff * eased);

            this.displayedBalance = current;
            this.el.balance.innerText = current.toLocaleString();

            if (progress < 1) {
                this.balanceAnimFrame = requestAnimationFrame(step);
            } else {
                this.displayedBalance = target;
                this.el.balance.innerText = target.toLocaleString();
            }
        };

        this.balanceAnimFrame = requestAnimationFrame(step);
    }

    _updateSoundButton() {
        this.el.btnSound.innerText = this.state.soundEnabled ? '🔊' : '🔇';
    }

    _toggleSound() {
        this._ensureAudio();
        this.state.soundEnabled = !this.state.soundEnabled;
        this._updateSoundButton();
        this._saveState();
        if (this.state.soundEnabled) this._playClick();
    }

    // Logic xử lý trò chơi (Lịch sử)
    _updateHistory(results) {
        this.state.history.unshift(results);
        if (this.state.history.length > 10) {
            this.state.history.pop();
        }
        this._saveState();
        this._renderHistory();
    }

    _renderHistory() {
        // Use DocumentFragment for batch DOM insertion (optimization)
        const fragment = document.createDocumentFragment();
        this.state.history.forEach(roundResults => {
            const item = document.createElement('div');
            item.className = 'history-item';
            item.innerHTML = roundResults.map(r => BauCuaGame.SYMBOLS[r].icon).join('');
            fragment.appendChild(item);
        });
        this.el.history.innerHTML = '';
        this.el.history.appendChild(fragment);
    }

    // Giao diện & Hiệu ứng (Visual Effects)
    _createCoinShower() {
        const count = 20;
        const fragment = document.createDocumentFragment();

        for (let i = 0; i < count; i++) {
            const coin = document.createElement('div');
            coin.className = 'coin-particle';
            coin.style.left = Math.random() * 100 + 'vw';
            coin.style.animationDuration = (Math.random() + 1.5) + 's';
            coin.style.animationDelay = Math.random() * 0.5 + 's';
            fragment.appendChild(coin);

            // Self-cleanup
            setTimeout(() => coin.remove(), 3000);
        }

        document.body.appendChild(fragment);
    }

    _createFireworks() {
        const colors = ['#ff0', '#f0f', '#0ff', '#f00', '#0f0', '#fff', '#ffa500'];
        const burstCount = 5;

        for (let b = 0; b < burstCount; b++) {
            const cx = 20 + Math.random() * 60;
            const cy = 10 + Math.random() * 40;

            setTimeout(() => {
                const fragment = document.createDocumentFragment();

                for (let i = 0; i < 20; i++) {
                    const particle = document.createElement('div');
                    particle.className = 'firework-particle';
                    particle.style.left = cx + 'vw';
                    particle.style.top = cy + 'vh';
                    particle.style.background = colors[Math.floor(Math.random() * colors.length)];

                    const angle = (Math.PI * 2 / 20) * i + Math.random() * 0.3;
                    const distance = 60 + Math.random() * 100;
                    particle.style.setProperty('--fw-x', Math.cos(angle) * distance + 'px');
                    particle.style.setProperty('--fw-y', Math.sin(angle) * distance + 'px');

                    fragment.appendChild(particle);

                    // Self-cleanup
                    setTimeout(() => particle.remove(), 1500);
                }

                document.body.appendChild(fragment);

                // Firework sounds
                this._playTone(800 + Math.random() * 400, 'sine', 0.1, 0.06);
                setTimeout(() => this._playTone(1200 + Math.random() * 300, 'sine', 0.15, 0.04), 100);
            }, b * 300);
        }
    }

    // Giao diện & Hiệu ứng (Thông báo)
    _showOverlay(title, details, type = '') {
        this.el.resultText.innerText = title;
        this.el.resultDetails.innerText = details;

        // Reset classes
        this.el.resultText.className = '';
        this.el.overlayContent.className = 'overlay-content';
        this.el.btnReset.classList.add('hidden');
        this.el.btnCloseOverlay.classList.remove('hidden');

        if (type === 'win') {
            this.el.resultText.classList.add('win');
        } else if (type === 'lose') {
            this.el.resultText.classList.add('lose');
        } else if (type === 'bigwin') {
            this.el.resultText.classList.add('bigwin');
            this.el.overlayContent.classList.add('bigwin');
        } else if (type === 'gameover') {
            this.el.resultText.classList.add('lose');
            this.el.overlayContent.classList.add('gameover');
        }

        this.el.overlay.classList.remove('hidden');
    }

    _closeOverlay() {
        this.el.overlay.classList.add('hidden');
    }

    _showToast(message) {
        this.el.toast.innerText = message;
        this.el.toast.classList.add('show');

        clearTimeout(this.toastTimeout);
        this.toastTimeout = setTimeout(() => {
            this.el.toast.classList.remove('show');
        }, 3000);
    }

    // Logic xử lý trò chơi (Lưu trữ)
    _saveState() {
        // Debounce: coalesce rapid successive saves (e.g. during animations)
        clearTimeout(this.saveTimer);
        this.saveTimer = setTimeout(() => {
            try {
                const toSave = {
                    balance: this.state.balance,
                    lastBets: this.state.lastBets,
                    selectedChip: this.state.selectedChip,
                    history: this.state.history,
                    soundEnabled: this.state.soundEnabled,
                };
                localStorage.setItem('bauCuaState', JSON.stringify(toSave));
            } catch (e) {
                // localStorage may be unavailable (private browsing, quota exceeded)
            }
        }, 100);
    }

    _loadState() {
        try {
            const saved = localStorage.getItem('bauCuaState');
            if (saved) {
                const p = JSON.parse(saved);
                return {
                    balance: p.balance ?? BauCuaGame.DEFAULT_STATE.balance,
                    currentBets: { ...BauCuaGame.DEFAULT_STATE.currentBets },
                    lastBets: p.lastBets ?? null,
                    selectedChip: p.selectedChip ?? BauCuaGame.DEFAULT_STATE.selectedChip,
                    isRolling: false,
                    isLidOpen: true,
                    history: Array.isArray(p.history) ? p.history : [],
                    soundEnabled: p.soundEnabled ?? true,
                };
            }
        } catch (e) {
            // Fallback to defaults
        }
        return {
            ...BauCuaGame.DEFAULT_STATE,
            currentBets: { ...BauCuaGame.DEFAULT_STATE.currentBets },
        };
    }
}

// Khởi tạo ứng dụng
const initGame = () => {
    if (!window.gameInstance) {
        window.gameInstance = new BauCuaGame();
    }
};

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initGame);
} else {
    initGame();
}
