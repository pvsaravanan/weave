import { v7 as uuidv7 } from 'uuid';

export type DocPropertyType = 'text' | 'number' | 'checkbox' | 'date';

export type DocProperty = {
  id: string;
  name: string;
  type: DocPropertyType;
};

export function createDocProperty(name: string, type: DocPropertyType): DocProperty {
  return { id: uuidv7(), name, type };
}
