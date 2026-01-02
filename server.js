const express = require('express');
const fs = require('fs');
const path = require('path');
const app = express();
const PORT = 3000;

// Path to music files
const MUSIC_DIR = path.join(__dirname, 'музыка');

// Middleware to serve static files for the UI
app.use(express.static('public'));

// Middleware to serve audio files with URL decoding
app.use('/media', express.static(MUSIC_DIR));

// API to list files and folders
app.get('/api/files', (req, res) => {
    try {
        const directoryStructure = scanDirectory(MUSIC_DIR);
        res.json(directoryStructure);
    } catch (error) {
        console.error('Error scanning directory:', error);
        res.status(500).json({ error: 'Failed to scan files' });
    }
});

// Helper function to scan directory recursively
function scanDirectory(dirPath) {
    const items = fs.readdirSync(dirPath, { withFileTypes: true });
    
    // Sort: Folders first, then files
    items.sort((a, b) => {
        if (a.isDirectory() && !b.isDirectory()) return -1;
        if (!a.isDirectory() && b.isDirectory()) return 1;
        return a.name.localeCompare(b.name);
    });

    return items
        .filter(item => {
            // Ignore hidden files like .DS_Store
            return !item.name.startsWith('.');
        })
        .map(item => {
            if (item.isDirectory()) {
                return {
                    type: 'folder',
                    name: item.name,
                    children: scanDirectory(path.join(dirPath, item.name))
                };
            } else {
                // Check if it's an audio file
                const ext = path.extname(item.name).toLowerCase();
                if (['.mp3', '.wav', '.ogg', '.m4a'].includes(ext)) {
                    return {
                        type: 'file',
                        name: item.name,
                        path: item.name // Relative path for the frontend (to be joined with current folder buffer if needed) or just name. 
                        // Actually, recursive structure makes flat paths harder. 
                        // Let's rely on the structure.
                    };
                }
                return null;
            }
        })
        .filter(item => item !== null); // Remove non-audio files
}

app.listen(PORT, () => {
    console.log(`Server running at http://localhost:${PORT}`);
    console.log(`Scanning music from: ${MUSIC_DIR}`);
});
