// ============================================================
//  add.js — Публичная видеоплатформа (ИСПРАВЛЕННАЯ)
//  Хранение в IndexedDB с метаданными
// ============================================================

// ===================== ИНИЦИАЛИЗАЦИЯ =====================

const DB_NAME = 'PublicMovieDB';
const DB_VERSION = 2;
const STORE_NAME = 'movies';

let db = null;
let movies = [];

// ===================== РАБОТА С БАЗОЙ ДАННЫХ =====================
async function requestPersistentStorage() {
    try {
        // Проверяем, доступно ли постоянное хранилище
        const isPersisted = await navigator.storage.persisted();
        if (!isPersisted) {
            // Запрашиваем у пользователя разрешение
            const permission = await navigator.storage.persist();
            if (permission) {
                console.log("✅ Постоянное хранилище активировано!");
            } else {
                console.warn("⚠️ Пользователь не дал разрешение на постоянное хранилище.");
            }
        }
    } catch (error) {
        console.error("❌ Ошибка при запросе хранилища:", error);
    }
}

// Вызовите эту функцию при загрузке страницы
document.addEventListener('DOMContentLoaded', async () => {
    await openDB();
    await requestPersistentStorage(); // <-- Добавьте эту строку
    await loadLibrary();
    // ... остальной код
});

function openDB() {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, DB_VERSION);

        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
            db = request.result;
            resolve(db);
        };

        request.onupgradeneeded = (event) => {
            const db = event.target.result;
            if (!db.objectStoreNames.contains(STORE_NAME)) {
                const store = db.createObjectStore(STORE_NAME, { keyPath: 'id', autoIncrement: true });
                store.createIndex('title', 'title', { unique: false });
                store.createIndex('date', 'date', { unique: false });
                store.createIndex('year', 'year', { unique: false });
                store.createIndex('genre', 'genre', { unique: false });
            }
        };
    });
}

function saveMovieToDB(movieData) {
    return new Promise((resolve, reject) => {
        const transaction = db.transaction([STORE_NAME], 'readwrite');
        const store = transaction.objectStore(STORE_NAME);
        const request = store.add(movieData);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

function getAllMoviesFromDB() {
    return new Promise((resolve, reject) => {
        const transaction = db.transaction([STORE_NAME], 'readonly');
        const store = transaction.objectStore(STORE_NAME);
        const request = store.getAll();
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

function deleteMovieFromDB(id) {
    return new Promise((resolve, reject) => {
        const transaction = db.transaction([STORE_NAME], 'readwrite');
        const store = transaction.objectStore(STORE_NAME);
        const request = store.delete(id);
        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
    });
}

function clearAllMoviesFromDB() {
    return new Promise((resolve, reject) => {
        const transaction = db.transaction([STORE_NAME], 'readwrite');
        const store = transaction.objectStore(STORE_NAME);
        const request = store.clear();
        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
    });
}

// ===================== ЗАГРУЗКА ФАЙЛОВ (ИСПРАВЛЕННАЯ) =====================

// ===================== ЗАГРУЗКА ФАЙЛОВ (С ПОДДЕРЖКОЙ БОЛЬШИХ ФАЙЛОВ) =====================

async function uploadMovie() {
    const progressFill = document.getElementById('uploadProgressFill');
    const progressText = document.getElementById('uploadProgressText');
    const progressContainer = document.getElementById('progressContainer');
    const submitBtn = document.querySelector('.submit-btn');

    progressContainer.style.display = 'flex';
    submitBtn.disabled = true;
    submitBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Загрузка...';

    try {
        // Получаем файл из input
        const fileInput = document.getElementById('movieFile');
        const file = fileInput.files[0];
        
        // Проверяем наличие файла
        if (!file) {
            throw new Error('Пожалуйста, выберите видеофайл');
        }

        // Проверяем размер файла (предупреждение для очень больших файлов)
        const fileSizeGB = file.size / (1024 * 1024 * 1024);
        if (fileSizeGB > 2) {
            const confirmMsg = `Файл размером ${fileSizeGB.toFixed(2)} ГБ. Загрузка может занять много времени. Продолжить?`;
            if (!confirm(confirmMsg)) {
                throw new Error('Загрузка отменена пользователем');
            }
        }

        // Получаем остальные данные из полей ввода
        const title = document.getElementById('movieTitle').value.trim();
        if (!title) {
            throw new Error('Пожалуйста, введите название фильма');
        }

        const description = document.getElementById('movieDescription').value.trim();
        const year = document.getElementById('movieYear').value.trim();
        const genre = document.getElementById('movieGenre').value.trim();
        const tagsRaw = document.getElementById('movieTags').value.trim();
        const tags = tagsRaw ? tagsRaw.split(',').map(t => t.trim()).filter(t => t) : [];
        const posterUrl = document.getElementById('moviePosterUrl').value.trim();
        const posterFile = document.getElementById('moviePosterFile').files[0];

        console.log(`📁 Загружаемый файл: ${file.name} (${(file.size / (1024 * 1024)).toFixed(2)} МБ)`);

        // ============================================================
        // 1. РАЗБИВАЕМ ФАЙЛ НА ЧАСТИ (CHUNKS)
        // ============================================================
        
        const CHUNK_SIZE = 5 * 1024 * 1024; // 5 МБ на часть (оптимально для стабильности)
        const totalChunks = Math.ceil(file.size / CHUNK_SIZE);
        const chunks = [];

        console.log(`🔪 Разбиваем на ${totalChunks} частей по ${CHUNK_SIZE / (1024 * 1024)} МБ`);

        // Читаем файл по частям с прогрессом
        for (let i = 0; i < totalChunks; i++) {
            const start = i * CHUNK_SIZE;
            const end = Math.min(start + CHUNK_SIZE, file.size);
            const chunk = file.slice(start, end);
            
            // Читаем часть как ArrayBuffer
            const chunkData = await new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = (e) => resolve(e.target.result);
                reader.onerror = (e) => reject(e.target.error);
                reader.readAsArrayBuffer(chunk);
            });
            
            chunks.push(chunkData);
            
            // Обновляем прогресс (в процентах)
            const progress = Math.round(((i + 1) / totalChunks) * 100);
            progressFill.style.width = progress + '%';
            progressText.textContent = progress + '%';
            
            // Логируем прогресс в консоль каждые 10%
            if (progress % 10 === 0 || progress === 100) {
                console.log(`📊 Прогресс: ${progress}% (${i + 1}/${totalChunks} частей)`);
            }
        }

        console.log('✅ Файл успешно разбит на части');

        // ============================================================
        // 2. ОБРАБОТКА ПОСТЕРА
        // ============================================================
        
        let posterBase64 = null;
        
        if (posterFile && posterFile instanceof File && posterFile.size > 0) {
            console.log('🖼️ Загружаем постер из файла...');
            const posterReader = new FileReader();
            posterBase64 = await new Promise((resolve, reject) => {
                posterReader.onload = () => resolve(posterReader.result);
                posterReader.onerror = () => reject(posterReader.error);
                posterReader.readAsDataURL(posterFile);
            });
            console.log('✅ Постер загружен');
        } else if (posterUrl) {
            try {
                new URL(posterUrl);
                posterBase64 = posterUrl;
                console.log('✅ Постер из URL:', posterUrl);
            } catch (e) {
                console.warn('⚠️ Невалидный URL постера, будет использован placeholder');
                posterBase64 = null;
            }
        }

        // ============================================================
        // 3. СОХРАНЕНИЕ В INDEXEDDB
        // ============================================================
        
        const movie = {
            title: title,
            description: description,
            year: year,
            genre: genre,
            tags: tags,
            poster: posterBase64,
            // Сохраняем массив частей вместо целого файла
            chunks: chunks,
            fileName: file.name,
            fileSize: file.size,
            fileType: file.type || 'video/mp4',
            date: new Date().toISOString(),
            views: 0,
            downloads: 0,
            // Дополнительная информация для статистики
            chunkSize: CHUNK_SIZE,
            totalChunks: totalChunks
        };

        console.log('💾 Сохраняем в базу данных...');
        await saveMovieToDB(movie);
        console.log('✅ Фильм сохранён в базе данных');

        // ============================================================
        // 4. ЗАВЕРШЕНИЕ ЗАГРУЗКИ
        // ============================================================

        // Сброс прогресса через 1.5 секунды
        setTimeout(() => {
            progressContainer.style.display = 'none';
            progressFill.style.width = '0%';
            progressText.textContent = '0%';
        }, 1500);

        // Обновляем библиотеку
        await loadLibrary();
        
        // Закрываем модальное окно
        closeModal('uploadModal');
        
        // Очищаем форму
        document.getElementById('uploadForm').reset();

        // Показываем сообщение об успехе с информацией о размере
        const sizeMB = (file.size / (1024 * 1024)).toFixed(2);
        const sizeText = sizeMB > 1024 
            ? (file.size / (1024 * 1024 * 1024)).toFixed(2) + ' ГБ'
            : sizeMB + ' МБ';
            
        alert(`✅ Фильм "${title}" успешно загружен!\n\n📁 Размер: ${sizeText}\n🧩 Частей: ${totalChunks}\n📅 Дата: ${new Date().toLocaleDateString('ru-RU')}`);

    } catch (error) {
        console.error('❌ Ошибка загрузки:', error);
        
        // Специальная обработка ошибки, если пользователь отменил
        if (error.message === 'Загрузка отменена пользователем') {
            alert('⏹️ Загрузка отменена');
        } else {
            alert('❌ Ошибка при загрузке фильма:\n' + error.message);
        }
        
        // Сбрасываем прогресс
        progressContainer.style.display = 'none';
        progressFill.style.width = '0%';
        progressText.textContent = '0%';
        
    } finally {
        submitBtn.disabled = false;
        submitBtn.innerHTML = '<i class="fas fa-check"></i> Загрузить фильм';
    }
}

// ===================== ОТРИСОВКА БИБЛИОТЕКИ =====================

function renderMovies(moviesList) {
    const grid = document.getElementById('moviesGrid');
    const countSpan = document.getElementById('movieCount');

    if (!moviesList || moviesList.length === 0) {
        grid.innerHTML = `
            <div class="placeholder">
                <i class="fas fa-film" style="font-size: 4rem; color: #555;"></i>
                <p style="font-size: 1.2rem; margin-top: 15px;">Ваша библиотека пуста</p>
                <p style="color: #666; margin-top: 10px;">Нажмите "Загрузить" чтобы добавить фильмы</p>
            </div>
        `;
        countSpan.textContent = '(0 фильмов)';
        return;
    }

    countSpan.textContent = `(${moviesList.length} фильмов)`;

    grid.innerHTML = moviesList.map((movie) => {
        const sizeMB = (movie.fileSize / (1024 * 1024)).toFixed(1);
        const sizeText = sizeMB > 1024 
            ? (movie.fileSize / (1024 * 1024 * 1024)).toFixed(2) + ' GB'
            : sizeMB + ' MB';

        const poster = movie.poster || 'https://via.placeholder.com/300x440/1a1a2e/555?text=No+Poster';
        const tags = movie.tags && movie.tags.length > 0 
            ? movie.tags.map(t => `<span>#${t}</span>`).join('') 
            : '';

        return `
            <div class="movie-card" data-id="${movie.id}">
                <div class="poster-container" onclick="openPlayer(${movie.id})">
                    <img src="${poster}" alt="${movie.title}" loading="lazy" 
                         onerror="this.src='https://via.placeholder.com/300x440/1a1a2e/555?text=No+Poster'" />
                    <div class="play-overlay">
                        <i class="fas fa-play-circle"></i>
                    </div>
                </div>
                <div class="info">
                    <h3 title="${movie.title}">${movie.title}</h3>
                    <div class="movie-meta">
                        ${movie.year ? `<span>${movie.year}</span>` : ''}
                        ${movie.genre ? `<span>${movie.genre}</span>` : ''}
                        <span>${sizeText}</span>
                    </div>
                    ${movie.description ? `<div class="movie-desc">${movie.description}</div>` : ''}
                    ${tags ? `<div class="tags">${tags}</div>` : ''}
                    <div class="action-buttons">
                        <button class="btn-play" onclick="openPlayer(${movie.id})">
                            <i class="fas fa-play"></i> Смотреть
                        </button>
                        <button class="btn-download" onclick="downloadMovie(${movie.id})">
                            <i class="fas fa-download"></i>
                        </button>
                        <button class="btn-delete" onclick="deleteMovie(${movie.id})">
                            <i class="fas fa-trash"></i>
                        </button>
                    </div>
                </div>
            </div>
        `;
    }).join('');

    if (window.movieURLs) {
        window.movieURLs.forEach(url => URL.revokeObjectURL(url));
    }
    window.movieURLs = [];
}

// ===================== ПОИСК И СОРТИРОВКА =====================

function filterAndSortMovies() {
    const searchQuery = document.getElementById('searchLibrary').value.toLowerCase().trim();
    const sortBy = document.getElementById('sortSelect').value;

    let filtered = movies;

    if (searchQuery) {
        filtered = filtered.filter(movie => 
            movie.title.toLowerCase().includes(searchQuery) ||
            (movie.description && movie.description.toLowerCase().includes(searchQuery)) ||
            (movie.genre && movie.genre.toLowerCase().includes(searchQuery)) ||
            (movie.tags && movie.tags.some(tag => tag.toLowerCase().includes(searchQuery)))
        );
    }

    switch (sortBy) {
        case 'date-desc':
            filtered.sort((a, b) => new Date(b.date) - new Date(a.date));
            break;
        case 'date-asc':
            filtered.sort((a, b) => new Date(a.date) - new Date(b.date));
            break;
        case 'name-asc':
            filtered.sort((a, b) => a.title.localeCompare(b.title));
            break;
        case 'name-desc':
            filtered.sort((a, b) => b.title.localeCompare(a.title));
            break;
        case 'size-desc':
            filtered.sort((a, b) => b.fileSize - a.fileSize);
            break;
        default:
            break;
    }

    renderMovies(filtered);
}

// ===================== ПЛЕЕР =====================

function openPlayer(id) {
    const movie = movies.find(m => m.id === id);
    if (!movie) return;

    const modal = document.getElementById('playerModal');
    const video = document.getElementById('playerVideo');
    const title = document.getElementById('playerTitle');
    const description = document.getElementById('playerDescription');
    const year = document.getElementById('playerYear');
    const genre = document.getElementById('playerGenre');
    const tags = document.getElementById('playerTags');

    let url;

    // Проверяем, как сохранён файл (массив частей или целый)
    if (movie.chunks && Array.isArray(movie.chunks) && movie.chunks.length > 0) {
        // Собираем все части в один Blob
        const blob = new Blob(movie.chunks, { type: movie.fileType || 'video/mp4' });
        url = URL.createObjectURL(blob);
        console.log(`🎬 Воспроизведение из ${movie.chunks.length} частей`);
    } else if (movie.video) {
        // Запасной вариант для старых файлов (целый файл)
        const blob = new Blob([movie.video], { type: movie.fileType || 'video/mp4' });
        url = URL.createObjectURL(blob);
        console.log('🎬 Воспроизведение целого файла');
    } else {
        alert('❌ Невозможно воспроизвести файл: данные повреждены');
        return;
    }

    if (!window.movieURLs) window.movieURLs = [];
    window.movieURLs.push(url);

    // Настраиваем плеер
    video.src = url;
    title.textContent = movie.title;
    description.textContent = movie.description || 'Описание отсутствует';
    year.textContent = movie.year ? `📅 ${movie.year}` : '';
    genre.textContent = movie.genre ? `🎭 ${movie.genre}` : '';
    tags.textContent = movie.tags && movie.tags.length > 0 ? `🏷️ ${movie.tags.join(', ')}` : '';

    modal.style.display = 'block';
    
    // Пробуем воспроизвести (если видео уже загружено)
    video.play().catch(e => {
        console.warn('Автовоспроизведение заблокировано:', e);
    });

    // Увеличиваем счётчик просмотров
    movie.views = (movie.views || 0) + 1;
    updateMovieStats(movie.id, 'views', movie.views);
}

function closePlayer() {
    const modal = document.getElementById('playerModal');
    const video = document.getElementById('playerVideo');
    if (video) {
        video.pause();
        video.src = '';
    }
    modal.style.display = 'none';
}

// ===================== СКАЧИВАНИЕ =====================

function downloadMovie(id) {
    const movie = movies.find(m => m.id === id);
    if (!movie) return;

    let blob;
    let url;

    // Проверяем, как сохранён файл
    if (movie.chunks && Array.isArray(movie.chunks) && movie.chunks.length > 0) {
        // Собираем все части в один Blob
        blob = new Blob(movie.chunks, { type: movie.fileType || 'video/mp4' });
        console.log(`⬇️ Скачивание из ${movie.chunks.length} частей`);
    } else if (movie.video) {
        // Запасной вариант для старых файлов
        blob = new Blob([movie.video], { type: movie.fileType || 'video/mp4' });
        console.log('⬇️ Скачивание целого файла');
    } else {
        alert('❌ Невозможно скачать файл: данные повреждены');
        return;
    }

    url = URL.createObjectURL(blob);
    
    // Получаем расширение файла
    const extension = movie.fileName ? movie.fileName.split('.').pop() : 'mp4';
    const filename = movie.title + '.' + extension;
    
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    
    setTimeout(() => URL.revokeObjectURL(url), 1000);

    // Увеличиваем счётчик скачиваний
    movie.downloads = (movie.downloads || 0) + 1;
    updateMovieStats(movie.id, 'downloads', movie.downloads);
}

// ===================== ОБНОВЛЕНИЕ СТАТИСТИКИ =====================

function updateMovieStats(id, field, value) {
    if (!db) return;
    
    const transaction = db.transaction([STORE_NAME], 'readwrite');
    const store = transaction.objectStore(STORE_NAME);
    const request = store.get(id);
    
    request.onsuccess = () => {
        const movie = request.result;
        if (movie) {
            movie[field] = value;
            store.put(movie);
        }
    };
    request.onerror = () => console.warn('Ошибка обновления статистики');
}

// ===================== УДАЛЕНИЕ =====================

async function deleteMovie(id) {
    if (!confirm('Удалить этот фильм из библиотеки?')) return;

    try {
        await deleteMovieFromDB(id);
        await loadLibrary();
    } catch (error) {
        console.error('Ошибка удаления:', error);
        alert('Не удалось удалить фильм');
    }
}

async function clearAllMovies() {
    if (!confirm('Удалить ВСЕ фильмы из библиотеки?')) return;
    if (!confirm('Это действие нельзя отменить. Вы уверены?')) return;

    try {
        await clearAllMoviesFromDB();
        await loadLibrary();
    } catch (error) {
        console.error('Ошибка очистки:', error);
        alert('Не удалось очистить библиотеку');
    }
}

// ===================== СТАТИСТИКА =====================

function updateStats() {
    const total = movies.length;
    const totalSize = movies.reduce((sum, m) => sum + (m.fileSize || 0), 0);
    const sizeMB = (totalSize / (1024 * 1024)).toFixed(1);
    const sizeText = sizeMB > 1024 
        ? (totalSize / (1024 * 1024 * 1024)).toFixed(2) + ' GB'
        : sizeMB + ' MB';

    document.getElementById('totalMovies').textContent = total;
    document.getElementById('totalSize').textContent = sizeText;
    
    if (total > 0) {
        const lastMovie = movies.reduce((a, b) => new Date(a.date) > new Date(b.date) ? a : b);
        document.getElementById('lastUpdate').textContent = new Date(lastMovie.date).toLocaleDateString('ru-RU');
    }

    if (navigator.storage && navigator.storage.estimate) {
        navigator.storage.estimate().then(estimate => {
            const used = (estimate.usage / estimate.quota * 100).toFixed(1);
            document.getElementById('storageUsed').textContent = used + '%';
        }).catch(() => {});
    }
}

// ===================== МОДАЛЬНЫЕ ОКНА =====================

function openModal(id) {
    document.getElementById(id).style.display = 'block';
}

function closeModal(id) {
    document.getElementById(id).style.display = 'none';
}

// ===================== ЗАГРУЗКА БИБЛИОТЕКИ =====================

async function loadLibrary() {
    try {
        const data = await getAllMoviesFromDB();
        movies = data;
        filterAndSortMovies();
        updateStats();
    } catch (error) {
        console.error('Ошибка загрузки библиотеки:', error);
    }
}

// ===================== ОБРАБОТЧИКИ СОБЫТИЙ =====================

document.addEventListener('DOMContentLoaded', async () => {
    try {
        await openDB();
        await loadLibrary();
    } catch (error) {
        console.error('Ошибка инициализации:', error);
        alert('Ошибка инициализации базы данных. Попробуйте перезагрузить страницу.');
    }

    document.getElementById('uploadBtn').addEventListener('click', () => openModal('uploadModal'));
    document.getElementById('statsBtn').addEventListener('click', () => {
        updateStats();
        openModal('statsModal');
    });
    
    document.getElementById('closeModal').addEventListener('click', () => closeModal('uploadModal'));
    document.getElementById('closeStats').addEventListener('click', () => closeModal('statsModal'));
    document.getElementById('closePlayer').addEventListener('click', closePlayer);
    
    window.addEventListener('click', (e) => {
        if (e.target.classList.contains('modal')) {
            e.target.style.display = 'none';
            if (e.target.id === 'playerModal') {
                closePlayer();
            }
        }
    });

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            document.querySelectorAll('.modal').forEach(m => {
                if (m.style.display === 'block') {
                    m.style.display = 'none';
                    if (m.id === 'playerModal') {
                        closePlayer();
                    }
                }
            });
        }
    });

    // ФОРМА ЗАГРУЗКИ - ИСПРАВЛЕННАЯ
    document.getElementById('uploadForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        
        // Проверяем файл ДО вызова uploadMovie
        const fileInput = document.getElementById('movieFile');
        if (!fileInput.files || fileInput.files.length === 0) {
            alert('❌ Пожалуйста, выберите видеофайл');
            return;
        }

        // Проверяем название
        const titleInput = document.getElementById('movieTitle');
        if (!titleInput.value.trim()) {
            alert('❌ Пожалуйста, введите название фильма');
            titleInput.focus();
            return;
        }

        await uploadMovie();
    });

    // Поиск и сортировка
    document.getElementById('searchLibrary').addEventListener('input', filterAndSortMovies);
    document.getElementById('sortSelect').addEventListener('change', filterAndSortMovies);

    // Синхронизация полей постера
    document.getElementById('moviePosterUrl').addEventListener('input', function() {
        if (this.value.trim()) {
            document.getElementById('moviePosterFile').value = '';
        }
    });

    document.getElementById('moviePosterFile').addEventListener('change', function() {
        if (this.files && this.files.length > 0) {
            document.getElementById('moviePosterUrl').value = '';
        }
    });
});

// ===================== ГЛОБАЛЬНЫЕ ФУНКЦИИ =====================

window.openPlayer = openPlayer;
window.closePlayer = closePlayer;
window.downloadMovie = downloadMovie;
window.deleteMovie = deleteMovie;
window.closeModal = closeModal;