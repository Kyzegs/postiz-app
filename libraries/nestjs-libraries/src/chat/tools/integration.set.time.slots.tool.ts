import { AgentToolInterface } from '@gitroom/nestjs-libraries/chat/agent.tool.interface';
import { createTool } from '@mastra/core/tools';
import { Injectable } from '@nestjs/common';
import z from 'zod';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';
import { IntegrationService } from '@gitroom/nestjs-libraries/database/prisma/integrations/integration.service';
import { IntegrationManager } from '@gitroom/nestjs-libraries/integrations/integration.manager';
import { checkAuth } from '@gitroom/nestjs-libraries/chat/auth.context';
import { slotSchema } from '@gitroom/nestjs-libraries/chat/tools/integration.time.slots.tool';
import {
  defaultBestTimes,
  PostingSlot,
  recommendedSlots,
} from '@gitroom/helpers/utils/posting.slots';

dayjs.extend(utc);
dayjs.extend(timezone);

@Injectable()
export class IntegrationSetTimeSlotsTool implements AgentToolInterface {
  constructor(
    private _integrationService: IntegrationService,
    private _integrationManager: IntegrationManager
  ) {}
  name = 'integrationSetTimeSlots';

  run() {
    return createTool({
      id: 'integrationSetTimeSlots',
      description: `This tool replaces the posting time slots of an integration (channel). Either pass "slots" (in UTC), or pass "postsPerWeek" and "timezone" to use the recommended slots: the goal spread over the platform's best days and hours (see integrationTimeSlots), each post at a random minute of its hour. Ask the user for their timezone when you don't know it. Read the current slots first with integrationTimeSlots and tell the user what changes`,
      inputSchema: z.object({
        integrationId: z
          .string()
          .describe('The id of the integration from the integrationList tool'),
        slots: z
          .array(slotSchema.extend({ time: slotSchema.shape.time.min(0).max(1439) }))
          .optional()
          .describe('The new slots, replacing all the current ones'),
        postsPerWeek: z
          .number()
          .int()
          .min(1)
          .max(21)
          .optional()
          .describe('Weekly posting goal, to generate the recommended slots'),
        timezone: z
          .string()
          .optional()
          .describe(
            'IANA timezone of the user (like Europe/Amsterdam), needed with postsPerWeek: the best hours are on their clock'
          ),
      }),
      mcp: {
        annotations: {
          title: 'Set Time Slots',
          readOnlyHint: false,
          destructiveHint: true,
          idempotentHint: false,
          openWorldHint: false,
        },
      },
      outputSchema: z.object({
        output: z
          .object({ slots: z.array(slotSchema) })
          .or(z.object({ errors: z.string() })),
      }),
      execute: async (inputData, context) => {
        checkAuth(inputData, context);
        const organizationId = JSON.parse(
          (context?.requestContext as any)?.get('organization') as string
        ).id;

        const integration = (
          await this._integrationService.getIntegrationsList(organizationId)
        ).find((p) => p.id === inputData.integrationId);
        if (!integration) {
          return { output: { errors: 'Integration not found' } };
        }

        let slots: PostingSlot[] | undefined = inputData.slots;
        if (inputData.postsPerWeek) {
          let offset: number;
          try {
            offset = dayjs().tz(inputData.timezone!).utcOffset();
          } catch (err) {
            offset = NaN;
          }
          if (!inputData.timezone || isNaN(offset)) {
            return {
              output: { errors: 'Pass a valid IANA timezone with postsPerWeek' },
            };
          }
          slots = recommendedSlots(
            this._integrationManager.getSocialIntegration(
              integration.providerIdentifier
            )?.bestTimes || defaultBestTimes,
            inputData.postsPerWeek,
            offset
          );
        }
        if (!slots) {
          return { output: { errors: 'Pass either slots or postsPerWeek' } };
        }

        const time = slots.map(({ time, day, window }) => ({
          time,
          ...(day === undefined ? {} : { day }),
          ...(window ? { window } : {}),
        }));
        await this._integrationService.setTimes(organizationId, integration.id, {
          time,
        });
        return { output: { slots: time } };
      },
    });
  }
}
