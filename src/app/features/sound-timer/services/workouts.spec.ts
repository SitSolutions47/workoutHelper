import { TestBed } from '@angular/core/testing';
import { createBreakStep } from '../model/workout';
import { Workouts } from './workouts';

describe('Workouts', () => {
  const create = () => {
    TestBed.resetTestingModule();
    return TestBed.inject(Workouts);
  };

  beforeEach(() => localStorage.clear());

  it('keeps changes after a restart', () => {
    const workouts = create();
    const { id } = workouts.create('Boxen');
    const step = createBreakStep(60);
    workouts.update(id, { steps: [step] });
    workouts.updateStep(id, { ...step, seconds: 90 });
    TestBed.tick();

    expect(create().find(id)).toMatchObject({ name: 'Boxen', steps: [{ seconds: 90 }] });
  });

  it('adds a deleted workout back where it was', () => {
    const workouts = create();
    workouts.create('C');
    const b = workouts.create('B');
    workouts.create('A');

    const index = workouts.remove(b.id);
    expect(workouts.all().map(({ name }) => name)).toEqual(['A', 'C']);

    workouts.add(b, index);
    expect(workouts.all().map(({ name }) => name)).toEqual(['A', 'B', 'C']);
  });
});
