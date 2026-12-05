const express = require('express');
const fs = require('fs');
const path = require('path');
const app = express();
const PORT = Number(process.env.PORT) || 3000;

// Path to music files
const MUSIC_DIR = path.join(__dirname, 'музыка');
const MEDIA_DIR = path.join(__dirname, 'медиа');

// Middleware to serve static files for the UI
app.use(express.static(path.join(__dirname, 'public')));

// Middleware to serve audio files with URL decoding
const mediaOptions = process.env.MEDIA_CDN_CACHE === '1' ? {
    setHeaders(res) {
        res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=300');
    },
} : undefined;

app.use('/media', express.static(MUSIC_DIR, mediaOptions));
app.use('/visuals', express.static(MEDIA_DIR, mediaOptions));

// API to list files and folders
app.get('/api/files', (req, res) => {
    try {
        const type = req.query.type || 'audio'; // 'audio' or 'visual'
        const baseDir = type === 'visual' ? MEDIA_DIR : MUSIC_DIR;

        console.log(`Scanning ${type} from ${baseDir}`);
        const directoryStructure = scanDirectory(baseDir, type);
        res.json(directoryStructure);
    } catch (error) {
        console.error('Error scanning directory:', error);
        res.status(500).json({ error: 'Failed to scan files' });
    }
});

// Helper function to scan directory recursively
function scanDirectory(dirPath, type = 'audio') {
    if (!fs.existsSync(dirPath)) {
        return [];
    }

    const items = fs.readdirSync(dirPath, { withFileTypes: true });

    // Sort: Folders first, then files
    items.sort((a, b) => {
        if (a.isDirectory() && !b.isDirectory()) return -1;
        if (!a.isDirectory() && b.isDirectory()) return 1;
        return a.name.localeCompare(b.name);
    });

    return items
        .filter(item => {
            // Ignore hidden files like .DS_Store or system folders
            return !item.name.startsWith('.') && item.name !== 'node_modules';
        })
        .map(item => {
            if (item.isDirectory()) {
                return {
                    type: 'folder',
                    name: item.name,
                    children: scanDirectory(path.join(dirPath, item.name), type)
                };
            } else {
                const ext = path.extname(item.name).toLowerCase();
                let valid = false;

                if (type === 'audio') {
                    if (['.mp3', '.wav', '.ogg', '.m4a'].includes(ext)) valid = true;
                } else if (type === 'visual') {
                    if (['.jpg', '.jpeg', '.png', '.gif', '.mp4', '.webm', '.mov'].includes(ext)) valid = true;
                }

                if (valid) {
                    return {
                        type: 'file',
                        name: item.name,
                        mediaType: type // Track type
                    };
                }
                return null;
            }
        })
        .filter(item => item !== null); // Remove non-matching files
}

app.listen(PORT, () => {
    console.log(`Server running at http://localhost:${PORT}`);
    console.log(`Scanning music from: ${MUSIC_DIR}`);
    console.log(`Scanning visuals from: ${MEDIA_DIR}`);
});
