import React, { useRef, useState } from 'react';
import { Folder, Upload, Info, Keyboard } from 'lucide-react';
import { Track } from '../../types/music';
import {
  getDirectoryPath,
  imageBlobToDataUrl,
  isCoverImageFile,
} from '../../utils/imageUtils';

interface SettingsViewProps {
  onLoadTracks: (tracks: Track[]) => { added: number; updated: number };
  tracksCount: number;
}

export function SettingsView({ onLoadTracks, tracksCount }: SettingsViewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [scanMessage, setScanMessage] = useState<string | null>(null);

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
      </div>
    </div>
  );
}