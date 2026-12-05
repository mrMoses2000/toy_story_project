const state = {
    files: [],       // Raw data from server
    currentTab: 'root', // 'root' or folder name
    activeAudio: [], // Array of { id, element, btnId }
    activeVisualSrc: '',
    volume: 1.0,
    currentTrackName: '',
    mode: 'audio' // 'audio' or 'visual'
};

const projectorChannel = new BroadcastChannel('projector_channel');

// DOM Elements
const grid = document.getElementById('sound-grid');
const nav = document.getElementById('category-nav');
const masterVolumeSlider = document.getElementById('master-volume');
const stopAllBtn = document.getElementById('stop-all-btn');
const tracksContainer = document.getElementById('tracks-container');
const refreshBtn = document.getElementById('refresh-files-btn');

const AUTO_REFRESH_MS = 8000;

let renderedMode = null;
let filesRequest = 0;
let lastHandledFilesRequest = 0;
let projectorWindow = null;
// Mode Buttons
const btnAudio = document.getElementById('mode-audio');
const btnVideo = document.getElementById('mode-video');
const btnProjector = document.getElementById('open-projector-btn');

async function init() {
    await reloadFiles();

    // Event Listeners
    masterVolumeSlider.addEventListener('input', updateVolume);
    stopAllBtn.addEventListener('click', stopAll);
    refreshBtn.addEventListener('click', () => reloadFiles());

    // Spacebar to stop
    document.addEventListener('keydown', (e) => {
        if (e.code === 'Space') {
            e.preventDefault(); // Prevent scrolling
            stopAll();
        }
    });

    // Cleanup ended audio
    setInterval(cleanupAudio, 1000);

    // Mode Switchers
    btnAudio.onclick = () => switchMode('audio');
    btnVideo.onclick = () => switchMode('visual');

    // Open Projector
    btnProjector.onclick = () => {
        openProjectorWindow();
    };

    setInterval(() => {
        if (!document.hidden) {
            reloadFiles(false);
        }
    }, AUTO_REFRESH_MS);
}

async function switchMode(newMode) {
    if (state.mode === newMode) return;

    state.mode = newMode;
    renderedMode = null;
    lastHandledFilesRequest = filesRequest;
    state.currentTab = 'root'; // Reset tab

    // UI Updates
    if (newMode === 'audio') {
        btnAudio.classList.add('active');
        btnVideo.classList.remove('active');
    } else {
        btnAudio.classList.remove('active');
        btnVideo.classList.add('active');
    }

    await reloadFiles(false);
}

async function reloadFiles(showError = true) {
    const mode = state.mode;
    const request = ++filesRequest;
    try {
        const res = await fetch(`/api/files?type=${mode}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const files = await res.json();
        if (request <= lastHandledFilesRequest) return;
        lastHandledFilesRequest = request;

        if (!showError && renderedMode === mode && JSON.stringify(files) === JSON.stringify(state.files)) {
            return;
        }

        state.files = files;
        renderNav();
        renderGrid();
        renderedMode = mode;
    } catch (e) {
        if (request < lastHandledFilesRequest) return;
        lastHandledFilesRequest = request;
        console.error("Failed to load files", e);
        if (showError) {
            grid.innerHTML = '<div style="color:red">Error loading files from server.</div>';
            renderedMode = null;
        }
    }
}

function renderNav() {
    nav.innerHTML = '';

    // Folders only
    const folders = state.files.filter(item => item.type === 'folder');
    const folderNames = new Set(folders.map(folder => folder.name));

    if (state.currentTab !== 'root' && !folderNames.has(state.currentTab)) {
        state.currentTab = folders.length > 0 ? folders[0].name : 'root';
    }

    // Auto-select first folder if currently root or invalid
    if (state.currentTab === 'root' && folders.length > 0) {
        state.currentTab = folders[0].name;
    }

    folders.forEach(item => {
        const btn = createNavBtn(item.name, item.name);
        nav.appendChild(btn);
    });
}

function createNavBtn(label, value) {
    const btn = document.createElement('button');
    btn.className = `nav-btn ${state.currentTab === value ? 'active' : ''}`;
    btn.innerText = label;
    btn.onclick = () => {
        state.currentTab = value;
        updateNavUI();
        renderGrid();
    };
    return btn;
}

function updateNavUI() {
    Array.from(nav.children).forEach(btn => {
        // Assume text matched folder name. 
        // Ideally we should use data attributes but for now innerText works as we used it during creation.
        const folderName = btn.innerText;
        const isCurrent = state.currentTab === folderName;

        if (isCurrent) {
            btn.classList.add('active');
        } else {
            btn.classList.remove('active');
        }

        // Check if ANY active audio belongs to this folder
        // Note: 'Generali' / 'Root' might be weird if I renamed it just 'General' in creation but 'root' in value.
        // But the previous step made folders ONLY.
        const isPlaying = state.activeAudio.some(a => a.folder === folderName);
        if (isPlaying) {
            btn.classList.add('has-playing');
        } else {
            btn.classList.remove('has-playing');
        }
    });
}

function getProjectorBounds() {
    const screenX = window.screenX ?? window.screenLeft ?? 0;
    const screenY = window.screenY ?? window.screenTop ?? 0;
    const outerWidth = window.outerWidth || window.innerWidth;
    const outerHeight = window.outerHeight || window.innerHeight;

    return {
        left: screenX + outerWidth,
        top: screenY,
        width: outerWidth,
        height: outerHeight
    };
}

function openProjectorWindow() {
    const bounds = getProjectorBounds();
    const features = [
        `width=${bounds.width}`,
        `height=${bounds.height}`,
        `left=${bounds.left}`,
        `top=${bounds.top}`,
        'menubar=no',
        'toolbar=no',
        'location=no',
        'status=no',
        'resizable=yes',
        'scrollbars=no'
    ].join(',');

    projectorWindow = window.open('projector.html', 'ProjectorWindow', features);
    if (!projectorWindow) {
        alert('Не удалось открыть окно проектора. Проверьте блокировку всплывающих окон.');
        return;
    }

    projectorWindow.focus();

    setTimeout(() => {
        try {
            projectorWindow.moveTo(bounds.left, bounds.top);
            projectorWindow.resizeTo(bounds.width, bounds.height);
        } catch (e) {
            // Some browsers block move/resize; user can move window manually.
        }
    }, 400);

    setTimeout(() => {
        projectorChannel.postMessage({ type: 'fullscreen' });
    }, 800);
}

function renderGrid() {
    grid.innerHTML = '';

    let itemsToRender = [];

    // Debug
    console.log('Rendering Grid:', state.currentTab, state.mode);

    if (state.currentTab === 'root') {
        itemsToRender = state.files.filter(item => item.type === 'file');
    } else {
        const folder = state.files.find(item => item.type === 'folder' && item.name === state.currentTab);
        if (folder) {
            itemsToRender = folder.children.filter(child => child.type === 'file');
        } else {
            console.warn('Folder not found:', state.currentTab);
        }
    }

    if (itemsToRender.length === 0) {
        grid.innerHTML = `<div style="color: grey; grid-column: 1/-1; text-align: center; margin-top: 50px;">No ${state.mode} files in this category</div>`;
        return;
    }

    itemsToRender.forEach(file => {
        // Handle URL encoding for safely
        const folderPart = state.currentTab === 'root' ? '' : encodeURIComponent(state.currentTab) + '/';
        const filePart = encodeURIComponent(file.name);

        // Dynamic base path depending on mode
        const basePath = state.mode === 'visual' ? '/visuals' : '/media';
        const fullPath = `${basePath}/${folderPart}${filePart}`;

        const card = createSoundCard(file.name, fullPath, file);
        grid.appendChild(card);

        // RESTORE STATE: Check if this file is currently playing (AUDIO ONLY)
        if (state.mode === 'audio') {
            const activeObj = state.activeAudio.find(a => a.src === fullPath);
            if (activeObj) {
                // Update UI to match playing state
                card.classList.add('playing');
                card.querySelector('.sound-status').innerText = 'Playing';
                card.querySelector('.play-icon').className = 'play-icon fa-solid fa-pause';

                // Sync Volume Slider
                const volSlider = card.querySelector('.card-volume');
                if (volSlider) {
                    volSlider.value = activeObj.volumeMultiplier;
                }

                // CRITICAL: Update the reference in the active object
                // The old 'card' DOM node is now garbage (detached), so we must point to the new one
                activeObj.card = card;
            }
        } else if (state.mode === 'visual') {
            if (state.activeVisualSrc === fullPath) {
                card.classList.add('playing');
            }
        }
    });
}

function createSoundCard(name, src, file) {
    const div = document.createElement('div');
    div.className = 'sound-card';
    div.id = `card-${name.replace(/\s+/g, '-')}`;

    // Create unique ID for this sound instance logic
    div.dataset.src = src;

    // Remove extension for display
    const displayName = name.replace(/\.[^/.]+$/, "");

    // Customize Content based on Mode
    if (state.mode === 'visual') {
        div.classList.add('preview-mode');

        // Determine type from extension
        const ext = name.split('.').pop().toLowerCase();
        const isVideo = ['mp4', 'webm', 'mov', 'avi'].includes(ext);

        let previewHTML = '';
        if (isVideo) {
            // Video Preview (Muted, generic poster or empty)
            previewHTML = `<video src="${src}" class="card-preview" muted preload="metadata"></video>`;
        } else {
            // Image Preview
            previewHTML = `<img src="${src}" class="card-preview" loading="lazy">`;
        }

        div.innerHTML = `
            ${previewHTML}
            <div class="sound-card-header">
                <div class="sound-name">${displayName}</div>
                <i class="play-icon fa-solid fa-eye"></i>
            </div>
        `;
    } else {
        // Audio Mode Layout
        div.innerHTML = `
            <div class="sound-card-header">
                <div class="sound-name">${displayName}</div>
                <i class="play-icon fa-solid fa-play"></i>
            </div>
            <div class="sound-duration-preview">--:--</div>
            <div class="sound-footer">
                <div class="sound-status">Ready</div>
                <input type="range" class="card-volume" min="0" max="1" step="0.05" value="1" title="Track Volume">
            </div>
        `;

        // Fetch Duration
        const tempAudio = new Audio(src);
        tempAudio.preload = 'metadata'; // Only head
        tempAudio.onloadedmetadata = () => {
            const dur = formatTime(tempAudio.duration);
            const preview = div.querySelector('.sound-duration-preview');
            if (preview) preview.innerText = dur;
        };
    }

    // Click on card body handles Play/Pause or Show
    div.onclick = (e) => {
        // Ignore if clicking slider
        if (e.target.classList.contains('card-volume')) return;

        if (state.mode === 'audio') {
            toggleSound(src, div);
        } else {
            // Visual Mode: Send to Projector
            projectorChannel.postMessage({
                type: 'show',
                src: src,
                volume: state.volume // Send current master volume
            });
            state.activeVisualSrc = src;

            // Visual feedback locally
            // Reset others
            document.querySelectorAll('.sound-card').forEach(c => c.classList.remove('playing'));
            div.classList.add('playing');
        }
    };


    // Volume Slider Logic (Audio Only)
    const volSlider = div.querySelector('.card-volume');
    if (volSlider) {
        volSlider.oninput = (e) => {
            e.stopPropagation();
            const newVol = parseFloat(e.target.value);
            // Update active audio volume if playing
            const active = state.activeAudio.find(a => a.src === src);
            if (active) {
                active.volumeMultiplier = newVol;
                active.audio.volume = state.volume * newVol;
            }
        };
    }

    return div;
}

function toggleSound(src, cardElement) {
    const existingIndex = state.activeAudio.findIndex(a => a.src === src);

    if (existingIndex !== -1) {
        // Toggle: If playing, pause/stop. 
        // User asked: "if click, turn on. click again, turn off."
        // We will STOP it to reset.
        const obj = state.activeAudio[existingIndex];
        stopSoundObj(obj);
    } else {
        // Play new
        playSound(src, cardElement);
    }
}

function playSound(src, cardElement) {
    const audio = new Audio(src);

    // Get individual volume slider value
    const volSlider = cardElement.querySelector('.card-volume');
    const trackVol = parseFloat(volSlider.value);

    audio.volume = state.volume * trackVol;
    audio.play().catch(e => console.error(e));

    // Update UI
    cardElement.classList.add('playing');
    cardElement.querySelector('.sound-status').innerText = 'Playing';
    cardElement.querySelector('.play-icon').className = 'play-icon fa-solid fa-pause';

    // Create Footer Row
    const row = createTrackRow(cardElement.querySelector('.sound-name').innerText, audio);
    tracksContainer.appendChild(row);

    const audioObj = {
        audio: audio,
        src: src, // ID to find it later
        card: cardElement,
        volumeMultiplier: trackVol,
        folder: state.currentTab, // Store origin folder
        row: row
    };

    state.activeAudio.push(audioObj);
    updateNavUI(); // Refresh nav to show indicators

    // Time Update for Slider
    audio.ontimeupdate = () => {
        updateRowProgress(row, audio);
    };

    // On end
    audio.onended = () => {
        stopSoundObj(audioObj, false); // Don't manually stop, naturally ended
    };
}

function createTrackRow(name, audio) {
    const div = document.createElement('div');
    div.className = 'track-row';
    div.innerHTML = `
        <div class="track-name-footer" title="${name}">${name}</div>
        <input type="range" class="track-seek" min="0" max="100" value="0">
        <div class="track-time">0:00 / 0:00</div>
        <button class="track-stop-btn"><i class="fa-solid fa-xmark"></i></button>
    `;

    const slider = div.querySelector('.track-seek');
    const timeDisplay = div.querySelector('.track-time');
    const stopBtn = div.querySelector('.track-stop-btn');

    // Seek Logic
    slider.oninput = (e) => {
        const percent = e.target.value;
        if (audio.duration) {
            audio.currentTime = (percent / 100) * audio.duration;
        }
    };

    // Stop Logic
    stopBtn.onclick = () => {
        // We need to find the specific obj again or pass it. 
        // We will duplicate logic slightly to be safe or find by row.
        // Actually better to find the obj in state to ensure clean removal.
        const found = state.activeAudio.find(a => a.row === div);
        if (found) stopSoundObj(found);
    };

    return div;
}

function updateRowProgress(row, audio) {
    if (!audio.duration) return;
    const slider = row.querySelector('.track-seek');
    const timeDisplay = row.querySelector('.track-time');

    // Only update slider if user is NOT dragging it? 
    // For simple implementation, update always (might jitter if dragging).
    // Better: check active element.
    if (document.activeElement !== slider) {
        const percent = (audio.currentTime / audio.duration) * 100;
        slider.value = percent;
    }

    // Update time text
    const cur = formatTime(audio.currentTime);
    const dur = formatTime(audio.duration);
    timeDisplay.innerText = `${cur} / ${dur}`;
}

function formatTime(seconds) {
    if (isNaN(seconds)) return "0:00";
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

function stopSoundObj(obj, manual = true) {
    if (manual) {
        obj.audio.pause();
        obj.audio.currentTime = 0;
    }

    // Remove from array
    state.activeAudio = state.activeAudio.filter(a => a !== obj);

    // Remove Footer Row
    if (obj.row) {
        obj.row.remove();
    }

    // Update UI
    if (obj.card) {
        // Check if other instances of same card exist (if overlap allowed)? 
        // With toggle logic, we likely enforce one instance per card for simplicity unless specified.
        // Current logic: findIndex found the first one. 

        // Only remove playing class if no other instances of THIS card are playing
        const others = state.activeAudio.filter(a => a.src === obj.src);
        if (others.length === 0) {
            obj.card.classList.remove('playing');
            obj.card.querySelector('.sound-status').innerText = 'Ready';
            obj.card.querySelector('.play-icon').className = 'play-icon fa-solid fa-play';
        }
    }

    updateNavUI();
}

function stopAll() {
    [...state.activeAudio].forEach(obj => stopSoundObj(obj, true));
    // Clone array because stopSoundObj modifies it
}

function updateVolume(e) {
    state.volume = parseFloat(e.target.value);
    // Update currently playing audio tracks
    state.activeAudio.forEach(obj => {
        obj.audio.volume = state.volume * obj.volumeMultiplier;
    });

    // Sync volume to Projector (for video)
    projectorChannel.postMessage({
        type: 'volume',
        volume: state.volume
    });
}

function cleanupAudio() {
    // Periodic garbage collection helper if onended fails or refs get stuck (rare but safe)
    state.activeAudio = state.activeAudio.filter(obj => !obj.audio.paused);
}

// updatePlayerBar removed

init();
