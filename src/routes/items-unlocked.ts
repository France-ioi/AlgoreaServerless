import { EventBusServer } from '../utils/lambda-eventbus-server';
import { handleItemsUnlocked } from '../handlers/items-unlocked';
import { itemsUnlockedEvent } from '../events/items-unlocked';

const eventHandlers = (eb: EventBusServer): void => {
  eb.on(itemsUnlockedEvent, handleItemsUnlocked, { supportedMajorVersion: 1 });
};

export { eventHandlers as itemsUnlockedEventHandlers };
