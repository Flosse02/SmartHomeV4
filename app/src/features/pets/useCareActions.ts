import { router } from 'expo-router';
import { alert, confirm } from '@/components/alert';
import { usePets } from './PetsContext';
import { formatDate, today, type Appointment, type CareItem, type Pet } from './types';

/** Done / Book / remove-booking: the same rules as the dashboard's Pets page. */
export function useCareActions() {
  const { act } = usePets();

  const run = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
    } catch (e) {
      alert('Couldn’t save', (e as Error).message);
    }
  };

  /** At-home items log in one tap; anything else opens the log form with the item ticked. */
  const doneItem = (item: CareItem) =>
    item.atHome
      ? run(() => act('logEntry', { entry: { petId: item.petId, date: today(), type: 'treatment', provider: 'home', completeItemIds: [item.id] } }))
      : router.push({ pathname: '/pet/log', params: { petId: item.petId, itemIds: item.id } });

  const bookItem = (item: CareItem) => router.push({ pathname: '/pet/schedule', params: { petId: item.petId, careItemId: item.id } });

  const doneAppt = (a: Appointment) =>
    router.push({ pathname: '/pet/log', params: { petId: a.petId, appointmentId: a.id, itemIds: a.careItemId ?? '' } });

  const removeAppt = async (a: Appointment, pet: Pet) => {
    if (await confirm('Remove booking?', `${pet.name}’s booking on ${formatDate(a.date)}.`, 'Remove', true)) {
      run(() => act('deleteAppointment', { id: a.id }));
    }
  };

  return { doneItem, bookItem, doneAppt, removeAppt };
}
