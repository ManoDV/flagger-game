const socket = io();
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();

function playSynthSound(type) {
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const osc = audioCtx.createOscillator();
    const gainNode = audioCtx.createGain();
    osc.connect(gainNode);
    gainNode.connect(audioCtx.destination);
    const now = audioCtx.currentTime;
    
    if (type === 'click') {
        osc.type = 'sine'; osc.frequency.setValueAtTime(600, now); osc.frequency.exponentialRampToValueAtTime(100, now + 0.15); gainNode.gain.setValueAtTime(0.2, now); gainNode.gain.exponentialRampToValueAtTime(0.01, now + 0.1); osc.start(now); osc.stop(now + 0.15);
    } else if (type === 'flag') {
        osc.type = 'triangle'; osc.frequency.setValueAtTime(900, now); osc.frequency.setValueAtTime(1400, now + 0.1); gainNode.gain.setValueAtTime(0.1, now); gainNode.gain.linearRampToValueAtTime(0, now + 0.3); osc.start(now); osc.stop(now + 0.3);
    } else if (type === 'win') {
        osc.type = 'sine'; osc.frequency.setValueAtTime(400, now); osc.frequency.setValueAtTime(600, now + 0.2); osc.frequency.setValueAtTime(800, now + 0.4); gainNode.gain.setValueAtTime(0.2, now); gainNode.gain.linearRampToValueAtTime(0, now + 1.0); osc.start(now); osc.stop(now + 1.0);
    } else if (type === 'coin') {
        osc.type = 'square'; osc.frequency.setValueAtTime(200, now); osc.frequency.linearRampToValueAtTime(800, now + 0.5); gainNode.gain.setValueAtTime(0.05, now); gainNode.gain.linearRampToValueAtTime(0, now + 0.5); osc.start(now); osc.stop(now + 0.5);
    }
}

function playChatSound() {
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const osc = audioCtx.createOscillator();
    const gainNode = audioCtx.createGain();
    osc.connect(gainNode);
    gainNode.connect(audioCtx.destination);
    const now = audioCtx.currentTime;
    osc.type = 'sine'; osc.frequency.setValueAtTime(800, now); osc.frequency.exponentialRampToValueAtTime(400, now + 0.1);
    gainNode.gain.setValueAtTime(0.3, now); gainNode.gain.exponentialRampToValueAtTime(0.01, now + 0.1);
    osc.start(now); osc.stop(now + 0.1);
}

let state = { myPlayerNum: null, currentTurn: 1, gameData: [], names: { 1: "P1", 2: "P2" } };

// DOM
const loginScreen = document.getElementById('login-screen');
const gameScreen = document.getElementById('game-screen');
const boardElement = document.getElementById('game-board');
const btnJoin = document.getElementById('btn-join');
const btnCpu = document.getElementById('btn-cpu');
const inputPlayer = document.getElementById('input-player');
const inputRoom = document.getElementById('input-room');
const statusMsg = document.getElementById('status-msg');
const roomIdDisplay = document.getElementById('room-id-display');
const btnRematch = document.getElementById('btn-rematch');
const rematchStatus = document.getElementById('rematch-status');
const gameFooter = document.getElementById('game-footer'); // Importante!

const nameP1El = document.getElementById('name-p1'); const nameP2El = document.getElementById('name-p2');
const scoreP1El = document.getElementById('score-p1'); const scoreP2El = document.getElementById('score-p2');
const winsP1El = document.getElementById('wins-p1'); const winsP2El = document.getElementById('wins-p2');
const containerP1 = document.querySelector('.player-score.p1'); const containerP2 = document.querySelector('.player-score.p2');

// CHAT ELEMENTS
const btnChatToggle = document.getElementById('btn-chat-toggle');
const chatMenu = document.getElementById('chat-menu');
const chatBubbleP1 = document.getElementById('chat-bubble-p1');
const chatBubbleP2 = document.getElementById('chat-bubble-p2');
const chatOptions = document.querySelectorAll('.chat-option');

btnJoin.addEventListener('click', () => {
    const name = inputPlayer.value.trim();
    const roomCode = inputRoom.value.trim();
    if (!name) return alert("Digite um nome!");
    if (audioCtx.state === 'suspended') audioCtx.resume();
    btnJoin.disabled = true; btnCpu.disabled = true; inputPlayer.disabled = true; inputRoom.disabled = true;
    btnJoin.textContent = "Conectando...";
    statusMsg.classList.remove('hidden');
    socket.emit('join-game', { name, roomCode });
});

btnCpu.addEventListener('click', () => {
    const name = inputPlayer.value.trim();
    if (!name) return alert("Digite um nome!");
    if (audioCtx.state === 'suspended') audioCtx.resume();
    btnJoin.disabled = true; btnCpu.disabled = true; inputPlayer.disabled = true; inputRoom.disabled = true;
    btnCpu.textContent = "Criando Bot...";
    socket.emit('join-pve', name);
});

socket.on('player-assigned', (num) => { state.myPlayerNum = num; document.title = `Flagger - P${num}`; statusMsg.textContent = "Aguardando oponente..."; });
socket.on('room-info', (id) => { roomIdDisplay.textContent = id; });
socket.on('waiting', (msg) => statusMsg.textContent = msg);
socket.on('error-msg', (msg) => { alert(msg); location.reload(); });

socket.on('game-start', (data) => {
    btnRematch.classList.remove('ready'); btnRematch.textContent = "Pedir Revanche"; btnRematch.disabled = false; rematchStatus.textContent = "";
    updateGameState(data);
    
    // MOSTRAR TELA E RODAPÉ (Correção aqui!)
    loginScreen.classList.add('hidden'); 
    gameScreen.classList.remove('hidden');
    gameFooter.classList.remove('hidden'); // <<-- Essa linha faltava!
    
    const coinOverlay = document.getElementById('coin-overlay');
    const coin = document.getElementById('coin');
    const coinText = document.getElementById('coin-result');
    coinOverlay.classList.remove('hidden'); coinText.textContent = "Sorteando turno...";
    playSynthSound('coin'); coin.style.transition = 'none'; coin.style.transform = 'rotateY(0deg)';
    setTimeout(() => {
        coin.style.transition = 'transform 3s ease'; coin.style.transform = 'rotateY(1800deg)';
        setTimeout(() => {
            playSynthSound('flag'); coinText.innerHTML = `<span style="color:#007bff">${data.names[1]} COMEÇA!</span>`;
            setTimeout(() => { coinOverlay.classList.add('hidden'); }, 1500);
        }, 3000);
    }, 100);
    renderBoard();
});

socket.on('game-update', (data) => {
    updateGameState(data);
    if (data.lastEvent) playSynthSound(data.lastEvent);
    renderBoard();
    if (data.gameOver) {
        let winnerName = data.winner ? state.names[data.winner] : "Empate";
        let color = data.winner === 1 ? '#007bff' : '#ff3333';
        triggerConfetti(color);
        setTimeout(() => alert(`Fim de jogo! Vencedor: ${winnerName}`), 500);
    }
});

socket.on('rematch-update', (requests) => {
    if (requests[state.myPlayerNum]) { btnRematch.textContent = "Aguardando..."; btnRematch.classList.add('ready'); btnRematch.disabled = true; }
    if (requests[1] && !requests[2]) rematchStatus.textContent = `${state.names[1]} quer revanche...`;
    else if (!requests[1] && requests[2]) rematchStatus.textContent = `${state.names[2]} quer revanche...`;
    else if (requests[1] && requests[2]) rematchStatus.textContent = "Reiniciando...";
});

socket.on('chat-message', (data) => {
    const { playerNum, msg } = data;
    playChatSound();
    const bubble = playerNum === 1 ? chatBubbleP1 : chatBubbleP2;
    bubble.textContent = msg; bubble.classList.remove('hidden');
    if (bubble.timeout) clearTimeout(bubble.timeout);
    bubble.timeout = setTimeout(() => { bubble.classList.add('hidden'); }, 3000);
});

socket.on('player-left', () => { alert("Oponente saiu!"); location.reload(); });

btnRematch.addEventListener('click', () => { playSynthSound('click'); socket.emit('request-rematch'); });
document.getElementById('btn-menu').addEventListener('click', () => { location.reload(); });

// CHAT LOGIC
btnChatToggle.addEventListener('click', (e) => {
    e.stopPropagation(); chatMenu.classList.toggle('hidden'); playSynthSound('click');
});
document.addEventListener('click', (e) => {
    if (!chatMenu.classList.contains('hidden') && !e.target.closest('#chat-menu') && e.target !== btnChatToggle) { chatMenu.classList.add('hidden'); }
});
chatOptions.forEach(btn => {
    btn.addEventListener('click', () => {
        const msg = btn.dataset.msg; socket.emit('send-chat', msg); chatMenu.classList.add('hidden'); playSynthSound('click');
    });
});

function updateGameState(data) {
    state.gameData = data.board; state.currentTurn = data.turn;
    if(data.names) state.names = data.names;
    scoreP1El.textContent = data.scores[1]; scoreP2El.textContent = data.scores[2];
    if (data.seriesScore) { winsP1El.textContent = data.seriesScore[1]; winsP2El.textContent = data.seriesScore[2]; }
    if (data.names) { nameP1El.textContent = data.names[1]; nameP2El.textContent = data.names[2]; }
    updateHUD();
}

function renderBoard() {
    boardElement.innerHTML = '';
    boardElement.style.setProperty('--rows', 10); boardElement.style.setProperty('--cols', 10);
    state.gameData.forEach((cellData) => {
        const cell = document.createElement('div'); cell.classList.add('cell');
        if (cellData.isOpen) applyCellState(cell, cellData);
        cell.addEventListener('click', () => {
            if (state.currentTurn === state.myPlayerNum && !cellData.isOpen) { socket.emit('click-cell', cellData.id); }
        });
        boardElement.appendChild(cell);
    });
}

function applyCellState(visualCell, cellData) {
    visualCell.classList.add('open');
    if (cellData.isMine) {
        visualCell.classList.add('mine');
        if (cellData.owner) visualCell.classList.add(cellData.owner === 1 ? 'p1' : 'p2');
        visualCell.innerHTML = '🚩';
    } else if (cellData.neighborCount > 0) {
        visualCell.textContent = cellData.neighborCount; visualCell.setAttribute('data-num', cellData.neighborCount);
    }
}

function updateHUD() {
    containerP1.classList.remove('active'); containerP2.classList.remove('active');
    if (state.currentTurn === 1) containerP1.classList.add('active'); else containerP2.classList.add('active');
}

function triggerConfetti(color) {
    const end = Date.now() + 2000;
    (function frame() {
        confetti({ particleCount: 5, angle: 60, spread: 55, origin: { x: 0 }, colors: [color, '#fff'] });
        confetti({ particleCount: 5, angle: 120, spread: 55, origin: { x: 1 }, colors: [color, '#fff'] });
        if (Date.now() < end) requestAnimationFrame(frame);
    }());
}