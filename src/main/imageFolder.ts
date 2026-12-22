import { basename, join, resolve } from 'node:path'
import { dialog, type BrowserWindow } from 'electron'
import type { ImageFolderResult } from '../shared/api'
import type { ImageStore } from './cards/images'
import type { Databases } from './db/databases'
import { getSetting, setSetting } from './db/settings'

/** Pictures get a folder of their own, so thousands of files never land among the user's files. */
const FOLDER_NAME = 'Pokemon card pictures'

export function getSavedImageFolder(user: Databases['user'], dataFolder: string): string {
  return getSetting(user, 'imageFolder') ?? join(dataFolder, 'images')
}

/** Asks for a folder. Only this dialog can change it: the interface cannot pass a path. */
export async function chooseImageFolder(
  window: BrowserWindow,
  images: ImageStore,
  user: Databases['user'],
): Promise<ImageFolderResult> {
  const current = images.getFolder()
  const { canceled, filePaths } = await dialog.showOpenDialog(window, {
    title: 'Choose where to save card pictures',
    buttonLabel: 'Save pictures here',
    properties: ['openDirectory', 'createDirectory'],
  })
  const chosen = filePaths[0]
  if (canceled || !chosen) return { folder: current, problem: null }

  const own = basename(chosen) === FOLDER_NAME || resolve(chosen) === resolve(current)
  const target = own ? chosen : join(chosen, FOLDER_NAME)
  if (resolve(target) === resolve(current)) return { folder: current, problem: null }

  try {
    await images.setFolder(target)
  } catch (error) {
    console.error('Picture folder refused:', error)
    return { folder: current, problem: `Pictures cannot be saved in ${target}. Nothing changed.` }
  }
  // Remembered first, so that a move cut short by closing the app continues at the next start.
  setOldFolders(user, [...new Set([...getOldFolders(user), current])])
  setSetting(user, 'imageFolder', target)
  const left = await moveOldPictures(images, user)
  if (!left.length) return { folder: target, problem: null }
  return {
    folder: target,
    problem:
      `New pictures are saved in the new folder, but some old ones could not be moved from ` +
      `${left.join(' and ')}. The app will try again the next time it starts.`,
  }
}

/** Moves what is still in earlier folders. Returns the folders that could not be emptied. */
export async function moveOldPictures(
  images: ImageStore,
  user: Databases['user'],
): Promise<string[]> {
  const left: string[] = []
  await Promise.all(
    getOldFolders(user).map(async (old) => {
      try {
        await images.moveFrom(old)
        setOldFolders(
          user,
          getOldFolders(user).filter((other) => other !== old),
        )
      } catch (error) {
        console.error(`Moving pictures from ${old} failed:`, error)
        left.push(old)
      }
    }),
  )
  return left
}

function getOldFolders(user: Databases['user']): string[] {
  return JSON.parse(getSetting(user, 'oldImageFolders') ?? '[]') as string[]
}

function setOldFolders(user: Databases['user'], folders: string[]): void {
  setSetting(user, 'oldImageFolders', JSON.stringify(folders))
}
