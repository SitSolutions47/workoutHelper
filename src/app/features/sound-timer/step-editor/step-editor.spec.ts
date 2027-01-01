import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { WorkoutStep, createBreakStep, createTimerStep } from '../model/workout';
import { Workouts } from '../services/workouts';
import { StepEditor } from './step-editor';

describe('StepEditor', () => {
  async function open(step: WorkoutStep) {
    const workouts = TestBed.inject(Workouts);
    const workout = workouts.create('Boxen');
    workouts.update(workout.id, { steps: [step] });
    const fixture = TestBed.createComponent(StepEditor);
    fixture.componentRef.setInput('id', workout.id);
    fixture.componentRef.setInput('stepId', step.id);
    await fixture.whenStable();
    return {
      fixture,
      element: fixture.nativeElement as HTMLElement,
      saved: () => workouts.find(workout.id)?.steps[0],
    };
  }

  const increase = (element: HTMLElement, label: string) => {
    const stepper = [...element.querySelectorAll('app-stepper')].find((node) =>
      node.textContent?.includes(label),
    );
    const buttons = stepper?.querySelectorAll('button') ?? [];
    buttons[buttons.length - 1]?.click();
  };

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
  });

  it('leaves the step alone until something is changed', async () => {
    const step = createTimerStep('Technik');
    const { saved } = await open(step);

    expect(saved()).toEqual(step);
  });

  it('saves titles and timer settings', async () => {
    const { fixture, element, saved } = await open(createTimerStep());
    const title = element.querySelector<HTMLInputElement>('.about input');
    if (title) {
      title.value = 'Sandsack';
      title.dispatchEvent(new Event('input'));
    }
    increase(element, 'Anzahl Runden');
    await fixture.whenStable();

    expect(saved()).toMatchObject({ title: 'Sandsack', settings: { rounds: 4 } });
    expect(element.querySelector('h1')?.textContent?.trim()).toBe('Sandsack');
  });

  it('announces the new length when a break changes', async () => {
    const { fixture, element, saved } = await open(createBreakStep(115, 'breaks.break'));
    increase(element, 'Dauer');
    await fixture.whenStable();

    expect(saved()).toMatchObject({ seconds: 120, announcement: 'breaks.break-120' });
  });
});
