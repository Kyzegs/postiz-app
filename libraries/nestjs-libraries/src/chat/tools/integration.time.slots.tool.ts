import { AgentToolInterface } from '@gitroom/nestjs-libraries/chat/agent.tool.interface';
import { createTool } from '@mastra/core/tools';
import { Injectable } from '@nestjs/common';
import z from 'zod';
import { IntegrationService } from '@gitroom/nestjs-libraries/database/prisma/integrations/integration.service';
import { IntegrationManager } from '@gitroom/nestjs-libraries/integrations/integration.manager';
import { PostsService } from '@gitroom/nestjs-libraries/database/prisma/posts/posts.service';
import { checkAuth } from '@gitroom/nestjs-libraries/chat/auth.context';
import {
  defaultBestTimes,
  PostingSlot,
} from '@gitroom/helpers/utils/posting.slots';

export const slotSchema = z.object({
  time: z
    .number()
    .int()
    .describe('Start of the slot in minutes from midnight UTC (0-1439)'),
  day: z
    .number()
    .int()
    .min(0)
    .max(6)
    .optional()
    .describe(
      'UTC weekday the slot starts on, 0 is Sunday. Without it the slot is every day'
    ),
  window: z
    .number()
    .int()
    .min(1)
    .max(720)
    .optional()
    .describe(
      'Minutes after "time" a post may go out at a random minute. Without it the post goes out at the exact time'
    ),
});

@Injectable()
export class IntegrationTimeSlotsTool implements AgentToolInterface {
  constructor(
    private _integrationService: IntegrationService,
    private _integrationManager: IntegrationManager,
    private _postsService: PostsService
  ) {}
  name = 'integrationTimeSlots';

  run() {
    return createTool({
      id: 'integrationTimeSlots',
      description: `This tool returns the posting time slots of an integration (channel), the platform's best posting times and the next free slot. Slots are in UTC. Use nextFreeSlot as the date of the integrationSchedulePostTool to post at the channel's next slot. Change the slots with the integrationSetTimeSlots tool`,
      inputSchema: z.object({
        integrationId: z
          .string()
          .describe('The id of the integration from the integrationList tool'),
      }),
      mcp: {
        annotations: {
          title: 'Get Time Slots',
          readOnlyHint: true,
          destructiveHint: false,
          idempotentHint: true,
          openWorldHint: false,
        },
      },
      outputSchema: z.object({
        output: z
          .object({
            slots: z.array(slotSchema),
            bestTimes: z
              .object({
                days: z.array(z.number()),
                hours: z.array(z.number()),
              })
              .describe(
                "The platform's best weekdays (0 is Sunday) and start hours of one-hour windows, best first, on the user's own clock. integrationSetTimeSlots with postsPerWeek spreads a goal over them"
              ),
            nextFreeSlot: z
              .string()
              .describe('The next free slot of the channel, in UTC'),
          })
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

        return {
          output: {
            slots: (JSON.parse(integration.postingTimes) as PostingSlot[]).map(
              ({ time, day, window }) => ({ time, day, window })
            ),
            bestTimes:
              this._integrationManager.getSocialIntegration(
                integration.providerIdentifier
              )?.bestTimes || defaultBestTimes,
            nextFreeSlot: await this._postsService.findFreeDateTime(
              organizationId,
              integration.id
            ),
          },
        };
      },
    });
  }
}
