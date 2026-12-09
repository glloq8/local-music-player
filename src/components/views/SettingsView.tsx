import React, { useRef, useState } from 'react';
import { Folder, Upload, Info, Keyboard, DatabaseBackup, Download, FileUp, Save } from 'lucide-react';
import { Track } from '../../types/music';
import {
  getDirectoryPath,
  imageBlobToDataUrl,
  isCoverImageFile,
} from '../../utils/imageUtils';
import {
  BackupExportResult,
  BackupProgress,
  BackupProgressCallback,
  downloadBlob,
  ImportMode,
} from '../../utils/backup';

export interface BackupImportSummary {
  trackCount: number;
  added: number;
  updated: number;
  playlistCount: number;
  likedCount: number;
  withoutAudio: number;
}

interface SettingsViewProps {
  onLoadTracks: (tracks: Track[]) => { added: number; updated: number };
  tracksCount: number;
  playlistsCount: number;
  likedCount: number;
  onExportBackup: (
    includeAudio: boolean,
    onProgress?: BackupProgressCallback
  ) => Promise<BackupExportResult>;
  onImportBackup: (
    file: File,
    mode: ImportMode,
    onProgress?: BackupProgressCallback
  ) => Promise<BackupImportSummary>;
}

type BackupBusy = 'export' | 'import' | null;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  const units = ['Ko', 'Mo', 'Go'];
  let value = bytes / 1024;
  let unit = 0;

  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }

  return `${value >= 10 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}

function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

export function SettingsView({
  onLoadTracks,
  tracksCount,
  playlistsCount,
  likedCount,
  onExportBackup,
  onImportBackup,
}: SettingsViewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const importInputRef = useRef<HTMLInputElement>(null);
  const [scanMessage, setScanMessage] = useState<string | null>(null);

  const [includeAudio, setIncludeAudio] = useState(true);
  const [importMode, setImportMode] = useState<ImportMode>('merge');
  const [busy, setBusy] = useState<BackupBusy>(null);
  const [progress, setProgress] = useState<BackupProgress | null>(null);
  const [backupMessage, setBackupMessage] = useState<string | null>(null);
  const [backupError, setBackupError] = useState(false);

  const handleFolderSelect = () => {
    if (fileInputRef.current) {
      fileInputRef.current.click();
    }
  };

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (!files) return;

    const mp3Files = Array.from(files).filter(
      (file) => file.type === 'audio/mpeg' || file.name.toLowerCase().endsWith('.mp3')
    );

    if (mp3Files.length === 0) {
      alert('Aucun fichier MP3 trouvé dans le dossier sélectionné.');
      event.target.value = '';
      return;
    }

    const { createTrackFromFile } = await import('../../utils/audioUtils');
    
    try {
      // Build a folder -> cover image map from files such as cover.jpg/folder.jpg.
      const coverFilesByDirectory = new Map<string, File>();
      Array.from(files).forEach((file) => {
        if (!isCoverImageFile(file)) return;

        const directory = getDirectoryPath(file.webkitRelativePath || file.name);
        if (!coverFilesByDirectory.has(directory)) {
          coverFilesByDirectory.set(directory, file);
        }
      });

      const coverByDirectory = new Map<string, string>();
      await Promise.all(
        Array.from(coverFilesByDirectory, async ([directory, file]) => {
          const dataUrl = await imageBlobToDataUrl(file);
          if (dataUrl) coverByDirectory.set(directory, dataUrl);
        })
      );

      const tracks = await Promise.all(
        mp3Files.map((file) => {
          const directory = getDirectoryPath(file.webkitRelativePath || file.name);
          return createTrackFromFile(file, coverByDirectory.get(directory));
        })
      );
      
      const { added, updated } = onLoadTracks(tracks);

      if (added === 0) {
        setScanMessage(
          updated > 0
            ? `Bibliothèque déjà à jour. ${updated} titre${updated === 1 ? '' : 's'} existant${updated === 1 ? '' : 's'} actualisé${updated === 1 ? '' : 's'}.`
            : 'Aucun titre trouvé.'
        );
      } else {
        setScanMessage(
          `${added} nouveau${added === 1 ? '' : 'x'} titre${added === 1 ? '' : 's'} ajouté${added === 1 ? '' : 's'}` +
            (updated > 0
              ? `, ${updated} titre${updated === 1 ? '' : 's'} existant${updated === 1 ? '' : 's'} actualisé${updated === 1 ? '' : 's'}.`
              : '.')
        );
      }
    } catch (error) {
      console.error('Erreur lors du chargement des titres :', error);
      alert('Erreur lors du chargement de certains titres. Veuillez réessayer.');
    } finally {
      // Allow selecting the same folder again to pick up newly added files.
      event.target.value = '';
    }
  };

  const handleExportBackup = async () => {
    setBusy('export');
    setProgress(null);
    setBackupError(false);
    setBackupMessage('Préparation de la sauvegarde…');

    try {
      const result = await onExportBackup(includeAudio, setProgress);
      downloadBlob(result.blob, result.fileName);

      const audioLabel =
        result.audioCount > 0
          ? `${plural(result.audioCount, 'fichier')} audio (${formatBytes(result.blob.size)})`
          : 'métadonnées uniquement';

      let message =
        `Sauvegarde exportée : ${plural(result.trackCount, 'titre')}, ` +
        `${plural(result.playlistCount, 'playlist')}, ` +
        `${plural(result.likedCount, 'titre')} ${result.likedCount === 1 ? 'aimé' : 'aimés'}, ${audioLabel}.`;

      if (includeAudio && result.audioCount < result.trackCount) {
        message +=
          result.audioCount === 0
            ? ' Aucun fichier audio n’a pu être inclus : rescannez votre dossier musical si nécessaire.'
            : ` ${plural(result.trackCount - result.audioCount, 'titre')} sans fichier audio : rescannez votre dossier musical si nécessaire.`;
      }

      setBackupMessage(message);
    } catch (error) {
      console.error('Erreur lors de l’export de la sauvegarde :', error);
      setBackupError(true);
      setBackupMessage(
        `Échec de l’export : ${error instanceof Error ? error.message : 'erreur inconnue'}.`
      );
    } finally {
      setBusy(null);
      setProgress(null);
    }
  };

  const handleImportSelect = () => {
    if (importInputRef.current) {
      importInputRef.current.click();
    }
  };

  const handleImportChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    if (importMode === 'replace' && tracksCount > 0) {
      const confirmed = window.confirm(
        `Remplacer votre bibliothèque actuelle (${plural(tracksCount, 'titre')}) par le contenu de cette sauvegarde ?`
      );
      if (!confirmed) return;
    }

    setBusy('import');
    setProgress(null);
    setBackupError(false);
    setBackupMessage('Lecture de la sauvegarde…');

    try {
      const result = await onImportBackup(file, importMode, setProgress);

      let message =
        `Import terminé : ${plural(result.trackCount, 'titre')} ` +
        `(${result.added} nouveau${result.added === 1 ? '' : 'x'}, ` +
        `${result.updated} mis à jour), ${plural(result.playlistCount, 'playlist')}, ` +
        `${plural(result.likedCount, 'titre')} ${result.likedCount === 1 ? 'aimé' : 'aimés'}.`;

      if (result.withoutAudio > 0) {
        message += ` ${plural(result.withoutAudio, 'titre')} sans fichier audio : rescannez votre dossier musical pour les rendre lisibles.`;
      }

      setBackupMessage(message);
    } catch (error) {
      console.error('Erreur lors de l’import de la sauvegarde :', error);
      setBackupError(true);
      setBackupMessage(
        `Import impossible : ${error instanceof Error ? error.message : 'erreur inconnue'}.`
      );
    } finally {
      setBusy(null);
      setProgress(null);
    }
  };

  const isBusy = busy !== null;
  const progressPercent =
    progress && progress.total > 0
      ? Math.min(100, Math.round((progress.current / progress.total) * 100))
      : 0;

  return (
    <div className="p-6 max-w-4xl">
      <h1 className="text-3xl font-bold text-white mb-8">Paramètres</h1>

      {/* Music Library Section */}
      <div className="bg-gray-900 rounded-lg p-6 mb-6">
        <h2 className="text-xl font-semibold text-white mb-4 flex items-center">
          <Folder className="w-5 h-5 mr-2" />
          Musicothèque
        </h2>
        
        <div className="space-y-4">
          <div className="flex items-center justify-between p-4 bg-gray-800 rounded-lg">
            <div>
              <p className="text-white font-medium">Bibliothèque actuelle</p>
              <p className="text-gray-400 text-sm">
                {tracksCount} titre{tracksCount === 1 ? '' : 's'} chargé{tracksCount === 1 ? '' : 's'}
              </p>
            </div>
            <button
              onClick={handleFolderSelect}
              className="px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded-md transition-colors flex items-center space-x-2"
            >
              <Upload className="w-4 h-4" />
              <span>Ajouter un dossier musical</span>
            </button>
          </div>

          <p
            role="status"
            className={`text-sm ${scanMessage ? 'text-green-400' : 'text-gray-400'}`}
          >
            {scanMessage ||
              'Le scan ajoute uniquement les fichiers MP3 qui ne sont pas déjà dans votre bibliothèque.'}
          </p>

          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".mp3,audio/mpeg,image/*"
            onChange={handleFileChange}
            className="hidden"
            webkitdirectory=""
            directory=""
          />
        </div>
      </div>

      {/* Backup & restore */}
      <div className="bg-gray-900 rounded-lg p-6 mb-6">
        <h2 className="text-xl font-semibold text-white mb-2 flex items-center">
          <DatabaseBackup className="w-5 h-5 mr-2" />
          Sauvegarde et restauration
        </h2>

        <p className="text-sm text-gray-400 mb-4">
          Exportez votre bibliothèque dans un fichier, puis importez-la dans un autre navigateur.
          La sauvegarde conserve les titres, albums, artistes, pochettes, playlists et titres aimés.
        </p>

        <p className="text-xs text-gray-500 mb-4">
          {plural(tracksCount, 'titre')} • {plural(playlistsCount, 'playlist')} •{' '}
          {plural(likedCount, 'titre')} {likedCount === 1 ? 'aimé' : 'aimés'}
        </p>

        <label
          htmlFor="backup-include-audio"
          className={`flex items-start gap-3 p-3 rounded-lg bg-gray-800/70 mb-4 ${
            isBusy ? 'opacity-60' : 'cursor-pointer'
          }`}
        >
          <input
            id="backup-include-audio"
            type="checkbox"
            checked={includeAudio}
            onChange={(event) => setIncludeAudio(event.target.checked)}
            disabled={isBusy}
            className="mt-1 accent-green-500"
          />
          <span>
            <span className="block text-sm font-medium text-white">
              Inclure les fichiers audio
            </span>
            <span className="block text-xs text-gray-400">
              Sauvegarde complète, plus volumineuse, mais immédiatement lisible dans l’autre
              navigateur. Sans cette option, il faudra rescanner le dossier musical après l’import
              pour pouvoir écouter la musique.
            </span>
          </span>
        </label>

        <div className="flex flex-wrap gap-3">
          <button
            onClick={handleExportBackup}
            disabled={isBusy || tracksCount === 0}
            className="px-4 py-2 bg-green-600 hover:bg-green-700 disabled:bg-gray-700 disabled:text-gray-400 disabled:cursor-not-allowed text-white rounded-md transition-colors flex items-center space-x-2"
          >
            <Download className="w-4 h-4" />
            <span>{busy === 'export' ? 'Export en cours…' : 'Exporter la bibliothèque'}</span>
          </button>

          <button
            onClick={handleImportSelect}
            disabled={isBusy}
            className="px-4 py-2 bg-gray-800 hover:bg-gray-700 disabled:bg-gray-800 disabled:text-gray-500 disabled:cursor-not-allowed text-white rounded-md transition-colors flex items-center space-x-2 border border-gray-700"
          >
            <FileUp className="w-4 h-4" />
            <span>{busy === 'import' ? 'Import en cours…' : 'Importer une sauvegarde'}</span>
          </button>

          <input
            ref={importInputRef}
            type="file"
            accept=".glloqify,.zip,application/zip"
            onChange={handleImportChange}
            className="hidden"
          />
        </div>

        <fieldset className="mt-5" disabled={isBusy}>
          <legend className="text-sm text-gray-300 mb-2">Mode d’import</legend>
          <div className="space-y-2">
            <label className="flex items-start gap-3 text-sm text-gray-300">
              <input
                type="radio"
                name="backup-import-mode"
                value="merge"
                checked={importMode === 'merge'}
                onChange={() => setImportMode('merge')}
                className="mt-1 accent-green-500"
              />
              <span>
                <span className="font-medium text-white">Fusionner</span> — ajoute les titres et
                playlists manquants, sans créer de doublons.
              </span>
            </label>
            <label className="flex items-start gap-3 text-sm text-gray-300">
              <input
                type="radio"
                name="backup-import-mode"
                value="replace"
                checked={importMode === 'replace'}
                onChange={() => setImportMode('replace')}
                className="mt-1 accent-green-500"
              />
              <span>
                <span className="font-medium text-white">Remplacer</span> — efface la bibliothèque
                actuelle avant d’importer la sauvegarde.
              </span>
            </label>
          </div>
        </fieldset>

        {progress && (
          <div className="mt-4">
            <div className="flex items-center justify-between text-xs text-gray-400 mb-1 gap-3">
              <span className="truncate">
                {progress.phase === 'reading' ? 'Lecture' : 'Écriture'} — {progress.label}
              </span>
              <span className="whitespace-nowrap">
                {progress.current} / {progress.total}
              </span>
            </div>
            <div
              className="h-1.5 bg-gray-800 rounded overflow-hidden"
              role="progressbar"
              aria-label="Progression de la sauvegarde"
              aria-valuemin={0}
              aria-valuemax={progress.total}
              aria-valuenow={progress.current}
            >
              <div
                className="h-full bg-green-500 transition-all"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>
        )}

        <p
          role="status"
          aria-live="polite"
          className={`mt-4 text-sm ${
            backupError ? 'text-red-400' : backupMessage ? 'text-green-400' : 'text-gray-400'
          }`}
        >
          {backupMessage ||
            'Le fichier exporté porte l’extension .glloqify. Conservez-le en lieu sûr : il contient votre bibliothèque.'}
        </p>
      </div>

      {/* Keyboard shortcuts */}
      <div className="bg-gray-900 rounded-lg p-6 mb-6">
        <h2 className="text-xl font-semibold text-white mb-4 flex items-center">
          <Keyboard className="w-5 h-5 mr-2" />
          Raccourcis clavier
        </h2>

        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-sm">
          {[
            ['Espace ou K', 'Lecture / pause'],
            ['← / →', 'Reculer / avancer de 5 secondes'],
            ['Maj + ← / →', 'Titre précédent / suivant'],
            ['J / L', 'Reculer / avancer de 10 secondes'],
            ['↑ / ↓', 'Changer le volume'],
            ['M', 'Couper / rétablir le son'],
            ['S', 'Lecture aléatoire'],
            ['R', 'Mode de répétition'],
            ['N / P', 'Titre suivant / précédent'],
            ['Ctrl+K ou /', 'Ouvrir la recherche globale'],
          ].map(([keys, description]) => (
            <div key={keys} className="flex items-center justify-between gap-3 py-1">
              <dt className="text-gray-400">{description}</dt>
              <dd>
                <kbd className="px-2 py-0.5 bg-gray-800 border border-gray-700 rounded text-xs text-gray-200 whitespace-nowrap">
                  {keys}
                </kbd>
              </dd>
            </div>
          ))}
        </dl>

        <p className="mt-4 text-xs text-gray-500">
          Les raccourcis sont ignorés lorsque vous tapez dans un champ de texte.
        </p>
      </div>

      {/* Instructions */}
      <div className="bg-blue-900/20 border border-blue-800 rounded-lg p-6">
        <h3 className="text-lg font-semibold text-white mb-3 flex items-center">
          <Info className="w-5 h-5 mr-2 text-blue-400" />
          Comment charger votre musique
        </h3>
        
        <div className="space-y-3 text-gray-300">
          <div className="flex items-start space-x-3">
            <span className="flex-shrink-0 w-6 h-6 bg-blue-600 text-white text-sm rounded-full flex items-center justify-center font-medium">1</span>
            <p>Cliquez sur le bouton « Ajouter un dossier musical » ci-dessus</p>
          </div>
          
          <div className="flex items-start space-x-3">
            <span className="flex-shrink-0 w-6 h-6 bg-blue-600 text-white text-sm rounded-full flex items-center justify-center font-medium">2</span>
            <p>Sélectionnez le dossier contenant vos fichiers MP3</p>
          </div>
          
          <div className="flex items-start space-x-3">
            <span className="flex-shrink-0 w-6 h-6 bg-blue-600 text-white text-sm rounded-full flex items-center justify-center font-medium">3</span>
            <p>L’application scanne le dossier et ajoute uniquement les fichiers MP3 absents de votre bibliothèque</p>
          </div>
          
          <div className="flex items-start space-x-3">
            <span className="flex-shrink-0 w-6 h-6 bg-blue-600 text-white text-sm rounded-full flex items-center justify-center font-medium">4</span>
            <p>Votre musique apparaît dans la section Bibliothèque et vous pouvez commencer à créer des playlists</p>
          </div>
        </div>

        <div className="mt-4 p-3 bg-yellow-900/20 border border-yellow-800 rounded">
          <p className="text-yellow-200 text-sm">
            <strong>Remarque :</strong> pour de meilleurs résultats, organisez vos fichiers MP3 avec des
            métadonnées correctes (artiste, titre, album). Les fichiers nommés au format
            « Artiste - Titre » sont analysés automatiquement. La pochette est lue depuis les tags ID3
            intégrés ou depuis cover.jpg / folder.jpg / front.jpg dans chaque dossier d’album. Vous
            pouvez aussi changer la pochette d’un album depuis la Bibliothèque ou la vue Album.
          </p>
        </div>

        <div className="mt-4 p-3 bg-gray-800/60 border border-gray-700 rounded flex items-start gap-3">
          <Save className="w-5 h-5 text-gray-400 flex-shrink-0 mt-0.5" />
          <p className="text-gray-300 text-sm">
            <strong className="text-white">Sauvegarde :</strong> le fichier .glloqify peut être
            importé sur n’importe quel navigateur ou ordinateur. Les fichiers MP3 d’origine ne sont
            jamais modifiés ni supprimés.
          </p>
        </div>
      </div>
    </div>
  );
}
