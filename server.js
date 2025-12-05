const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static('public'));

const CONFIG = { rows: 10, cols: 10, mines: 31 };

let rooms = {}; 
let waitingRoomId = null; 
let playerRoomMap = {}; 

function createGame(roomId, isRematch = false) {
    if (!rooms[roomId]) return;
    if (!isRematch) rooms[roomId].seriesScore = { 1: 0, 2: 0 };

    rooms[roomId].board = [];
    rooms[roomId].turn = 1; 
    rooms[roomId].minesFound = 0;
    rooms[roomId].gameOver = false;
    rooms[roomId].gameActive = true;
    rooms[roomId].rematchRequests = { 1: false, 2: false };
    
    rooms[roomId].players.forEach(p => p.score = 0);

    const totalCells = CONFIG.rows * CONFIG.cols;
    for (let i = 0; i < totalCells; i++) {
        rooms[roomId].board.push({ id: i, isMine: false, neighborCount: 0, isOpen: false, owner: null });
    }

    let minesPlaced = 0;
    while (minesPlaced < CONFIG.mines) {
        const r = Math.floor(Math.random() * totalCells);
        if (!rooms[roomId].board[r].isMine) {
            rooms[roomId].board[r].isMine = true;
            minesPlaced++;
        }
    }
    calculateNeighbors(roomId);
}

function calculateNeighbors(roomId) {
    const board = rooms[roomId].board;
    for (let i = 0; i < board.length; i++) {
        const cell = board[i];
        if (cell.isMine) continue;
        const x = i % CONFIG.cols;
        const y = Math.floor(i / CONFIG.cols);
        let count = 0;
        for (let dx = -1; dx <= 1; dx++) {
            for (let dy = -1; dy <= 1; dy++) {
                if (dx === 0 && dy === 0) continue;
                const nx = x + dx, ny = y + dy;
                if (nx >= 0 && nx < CONFIG.cols && ny >= 0 && ny < CONFIG.rows) {
                    if (board[ny * CONFIG.cols + nx].isMine) count++;
                }
            }
        }
        cell.neighborCount = count;
    }
}

function serverFloodFill(roomId, index) {
    const board = rooms[roomId].board;
    const stack = [index];
    while (stack.length > 0) {
        const idx = stack.pop();
        const x = idx % CONFIG.cols;
        const y = Math.floor(idx / CONFIG.cols);
        for (let dx = -1; dx <= 1; dx++) {
            for (let dy = -1; dy <= 1; dy++) {
                const nx = x + dx, ny = y + dy;
                if (nx >= 0 && nx < CONFIG.cols && ny >= 0 && ny < CONFIG.rows) {
                    const nIdx = ny * CONFIG.cols + nx;
                    const neighbor = board[nIdx];
                    if (!neighbor.isOpen && !neighbor.isMine) {
                        neighbor.isOpen = true;
                        if (neighbor.neighborCount === 0) stack.push(nIdx);
                    }
                }
            }
        }
    }
}

// --- BOT CHAT ---
function cpuChat(roomId, message) {
    const room = rooms[roomId];
    if (!room) return;
    setTimeout(() => {
        io.to(roomId).emit('chat-message', { playerNum: 2, msg: message });
    }, 1500);
}

function cpuMove(roomId) {
    const room = rooms[roomId];
    if (!room || !room.gameActive || room.gameOver) return;
    const delay = Math.floor(Math.random() * 1000) + 1000;

    setTimeout(() => {
        if (!room.gameActive || room.turn !== 2 || room.gameOver) return;
        const closedCells = room.board.filter(c => !c.isOpen);
        if (closedCells.length === 0) return;
        const randomCell = closedCells[Math.floor(Math.random() * closedCells.length)];
        processClick(roomId, 2, randomCell.id);
    }, delay);
}

function processClick(roomId, playerNum, index) {
    const room = rooms[roomId];
    if (!room || !room.gameActive) return;
    if (room.turn !== playerNum) return;
    if (room.board[index].isOpen) return;

    const cell = room.board[index];
    const player = room.players.find(p => p.num === playerNum);
    cell.isOpen = true;
    let sound = 'click';

    if (cell.isMine) {
        sound = 'flag';
        cell.owner = player.num;
        player.score++;
        room.minesFound++;

        if (room.isPvE && playerNum === 1 && !room.gameOver && Math.random() < 0.3) {
            cpuChat(roomId, "hahaha");
        }

        const majorityToWin = Math.ceil(CONFIG.mines / 2);
        if (player.score >= majorityToWin || room.minesFound >= CONFIG.mines) {
            room.gameActive = false;
            room.gameOver = true;
            sound = 'win';
            
            if (player.score >= majorityToWin) room.seriesScore[player.num]++;
            else if (room.players[0].score > room.players[1].score) room.seriesScore[1]++;
            else if (room.players[1].score > room.players[0].score) room.seriesScore[2]++;

            if (room.isPvE) {
                if (room.players[1].score > room.players[0].score) cpuChat(roomId, "hahaha");
                else cpuChat(roomId, "GG");
            }
        }
        
        if (room.gameActive && playerNum === 2 && room.isPvE) cpuMove(roomId);

    } else {
        if (cell.neighborCount === 0) serverFloodFill(roomId, index);
        room.turn = room.turn === 1 ? 2 : 1;
        if (room.gameActive && room.turn === 2 && room.isPvE) cpuMove(roomId);
    }

    io.to(roomId).emit('game-update', {
        board: room.board,
        turn: room.turn,
        scores: { 1: room.players[0].score, 2: room.players[1].score },
        seriesScore: room.seriesScore,
        lastEvent: sound,
        gameOver: room.gameOver,
        winner: room.gameOver ? (room.players[0].score > room.players[1].score ? 1 : 2) : null
    });
}

io.on('connection', (socket) => {
    console.log(`⚡ Conectado: ${socket.id}`);

    socket.on('join-pve', (playerName) => {
        const roomId = "PVE-" + Math.random().toString(36).substr(2, 6).toUpperCase();
        rooms[roomId] = { id: roomId, players: [], board: [], gameActive: false, seriesScore: {1:0, 2:0}, rematchRequests: {1:false, 2:false}, isPvE: true };
        socket.join(roomId);
        playerRoomMap[socket.id] = roomId;
        rooms[roomId].players.push({ id: socket.id, num: 1, name: playerName.substring(0, 12), score: 0 });
        rooms[roomId].players.push({ id: 'cpu', num: 2, name: 'Bot 🤖', score: 0 });
        socket.emit('player-assigned', 1);
        socket.emit('room-info', "Treino vs CPU");
        createGame(roomId, false);
        io.to(roomId).emit('game-start', {
            board: rooms[roomId].board, turn: 1, names: { 1: playerName, 2: 'Bot 🤖' }, scores: { 1: 0, 2: 0 }, seriesScore: rooms[roomId].seriesScore
        });
    });

    socket.on('join-game', ({ name, roomCode }) => {
        let roomId = null;
        let isPrivate = false;
        if (roomCode && roomCode.trim().length > 0) { roomId = roomCode.trim(); isPrivate = true; }

        if (isPrivate) {
            if (!rooms[roomId]) rooms[roomId] = { id: roomId, players: [], board: [], gameActive: false, seriesScore: {1:0, 2:0}, rematchRequests: {1:false, 2:false} };
            if (rooms[roomId].players.length >= 2) { socket.emit('error-msg', "Essa sala privada está cheia!"); return; }
            joinRoom(socket, roomId, name);
        } else {
            if (waitingRoomId) { joinRoom(socket, waitingRoomId, name); waitingRoomId = null; }
            else {
                roomId = Math.random().toString(36).substr(2, 6).toUpperCase();
                rooms[roomId] = { id: roomId, players: [], board: [], gameActive: false, seriesScore: {1:0, 2:0}, rematchRequests: {1:false, 2:false} };
                joinRoom(socket, roomId, name); waitingRoomId = roomId; socket.emit('waiting', "Procurando oponente...");
            }
        }
    });

    function joinRoom(socket, roomId, name) {
        socket.join(roomId); playerRoomMap[socket.id] = roomId;
        const playerNum = rooms[roomId].players.length + 1;
        rooms[roomId].players.push({ id: socket.id, num: playerNum, name: name.substring(0, 12), score: 0 });
        socket.emit('player-assigned', playerNum); socket.emit('room-info', roomId);
        if (rooms[roomId].players.length === 2) {
            createGame(roomId, false);
            const p1 = rooms[roomId].players[0]; const p2 = rooms[roomId].players[1];
            io.to(roomId).emit('game-start', { board: rooms[roomId].board, turn: 1, names: { 1: p1.name, 2: p2.name }, scores: { 1: 0, 2: 0 }, seriesScore: rooms[roomId].seriesScore });
        } else if (rooms[roomId].players.length === 1 && roomId !== waitingRoomId) {
            socket.emit('waiting', `Sala criada! Código: ${roomId}. Aguardando...`);
        }
    }

    socket.on('click-cell', (index) => {
        const roomId = playerRoomMap[socket.id];
        if (!roomId || !rooms[roomId]) return;
        const player = rooms[roomId].players.find(p => p.id === socket.id);
        if (!player) return;
        processClick(roomId, player.num, index);
    });

    socket.on('send-chat', (msg) => {
        const roomId = playerRoomMap[socket.id];
        if (!roomId || !rooms[roomId]) return;
        const player = rooms[roomId].players.find(p => p.id === socket.id);
        if (!player) return;
        
        io.to(roomId).emit('chat-message', { playerNum: player.num, msg: msg });

        if (rooms[roomId].isPvE && player.num === 1) {
            if (msg === "ta de hack!") cpuChat(roomId, "hahaha");
            if (msg === "Boa!") cpuChat(roomId, "GG");
            if (msg === "GG") cpuChat(roomId, "GG");
            if (msg === "eita!") cpuChat(roomId, "😂");
        }
    });

    socket.on('request-rematch', () => {
        const roomId = playerRoomMap[socket.id];
        if (!roomId || !rooms[roomId]) return;
        const room = rooms[roomId];
        const player = room.players.find(p => p.id === socket.id);
        if (!player) return;
        room.rematchRequests[player.num] = true;
        if (room.isPvE) room.rematchRequests[2] = true;
        io.to(roomId).emit('rematch-update', room.rematchRequests);
        if (room.rematchRequests[1] && room.rematchRequests[2]) {
            createGame(roomId, true);
            io.to(roomId).emit('game-start', { board: room.board, turn: 1, names: { 1: room.players[0].name, 2: room.players[1].name }, scores: { 1: 0, 2: 0 }, seriesScore: room.seriesScore });
        }
    });

    socket.on('disconnect', () => {
        const roomId = playerRoomMap[socket.id];
        if (roomId && rooms[roomId]) {
            if (!rooms[roomId].isPvE) {
                io.to(roomId).emit('player-left');
                if (waitingRoomId === roomId) waitingRoomId = null;
            }
            delete rooms[roomId];
        }
        delete playerRoomMap[socket.id];
    });
});

server.listen(3000, () => { console.log('🚀 Servidor rodando na porta 3000'); });