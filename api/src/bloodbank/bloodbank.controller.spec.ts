import { Test, TestingModule } from '@nestjs/testing';
import { BloodbankController } from './bloodbank.controller';

describe('BloodbankController', () => {
  let controller: BloodbankController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [BloodbankController],
    }).compile();

    controller = module.get<BloodbankController>(BloodbankController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
