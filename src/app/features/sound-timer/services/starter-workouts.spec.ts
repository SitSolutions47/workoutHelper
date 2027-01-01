import { TestBed } from '@angular/core/testing';
import { StarterWorkouts } from './starter-workouts';
import { Workouts } from './workouts';

describe('StarterWorkouts', () => {
  beforeEach(() => localStorage.clear());

  const setup = () => ({
    starter: TestBed.inject(StarterWorkouts),
    workouts: TestBed.inject(Workouts),
  });

  it('adds a group after what the user already has', () => {
    const { starter, workouts } = setup();
    const own = workouts.create('Mine');
    starter.addOnce();

    const [group] = workouts.groups();
    expect(workouts.groups()).toHaveLength(1);
    expect(workouts.all()[0].id).toBe(own.id);
    expect(workouts.all().length).toBeGreaterThan(5);
    expect(
      workouts
        .all()
        .slice(1)
        .every(({ groupId }) => groupId === group.id),
    ).toBe(true);
  });

  it('does not bring back what the user deleted', () => {
    const { starter, workouts } = setup();
    starter.addOnce();
    workouts.all().forEach(({ id }) => workouts.remove(id));
    starter.addOnce();
    TestBed.resetTestingModule();

    const next = setup();
    next.starter.addOnce();
    expect(next.workouts.groups().length).toBeLessThanOrEqual(1);
    expect(next.workouts.all()).toEqual([]);
  });
});
