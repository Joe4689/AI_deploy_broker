import type { NewNoteTag, NoteTag, NoteTags, NoteTagStatus, TagMatch, TagReview } from '../../types';
import { TagExistsError } from '../noteTags';
import { ApiError } from './http';
import { toLocalized } from './mappers';
import { liveHttp } from './session';

interface BackendNoteTagDto extends Omit<NoteTag, 'status' | 'createdBy'> {
  status: Uppercase<NoteTagStatus>;
  createdBy: { id: string; fullName: string } | null;
}

const mapTag = ({ status, createdBy, ...tag }: BackendNoteTagDto): NoteTag => ({
  ...tag,
  status: status.toLowerCase() as NoteTagStatus,
  createdBy: createdBy && toLocalized(createdBy.fullName),
});

export const noteTags = {
  list: async (): Promise<NoteTags> => {
    const dto = await liveHttp.get<Omit<NoteTags, 'custom'> & { custom: BackendNoteTagDto[] }>('/note-tags');
    return { ...dto, custom: dto.custom.map(mapTag) };
  },

  match: async ({ name, description }: Pick<NewNoteTag, 'name' | 'description'>): Promise<TagMatch> => {
    const dto = await liveHttp.post<Omit<TagMatch, 'similar'> & { similar: BackendNoteTagDto[] }>('/note-tags/match', { name, description });
    return { ...dto, similar: dto.similar.map(mapTag) };
  },

  create: async (input: NewNoteTag): Promise<NoteTag> => {
    try {
      return mapTag(await liveHttp.post<BackendNoteTagDto>('/note-tags', input));
    } catch (error) {
      if (error instanceof ApiError && error.code === 'TAG_EXISTS') throw new TagExistsError();
      throw error;
    }
  },

  review: async (id: string, { status, ...change }: TagReview): Promise<NoteTag> => mapTag(await liveHttp.patch<BackendNoteTagDto>(`/note-tags/${id}`, { ...change, status: status.toUpperCase() })),

  remove: async (id: string): Promise<void> => {
    await liveHttp.del(`/note-tags/${id}`);
  },
};
