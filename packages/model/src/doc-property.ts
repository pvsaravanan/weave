import { v7 as uuidv7 } from 'uuid';

export type DocPropertyType = 'text' | 'number' | 'checkbox' | 'date';

export type DocProperty = {
  id: string;
  name: string;
  type: DocPropertyType;
  order: string;
};

export function createDocProperty(name: string, type: DocPropertyType, order: string): DocProperty {
  return { id: uuidv7(), name, type, order };
}
