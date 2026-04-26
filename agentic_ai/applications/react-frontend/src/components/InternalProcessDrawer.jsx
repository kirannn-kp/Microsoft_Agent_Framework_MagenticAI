import React, { useRef, useEffect, useState } from 'react';
import {
  Drawer,
  Toolbar,
  Box,
  Typography,
  Divider,
  Accordion,
  AccordionSummary,
  AccordionDetails,
  Chip,
  ToggleButtonGroup,
  ToggleButton,
  Tooltip,
} from '@mui/material';
import {
  Psychology as BrainIcon,
  ExpandMore as ExpandMoreIcon,
  TableRows as LogIcon,
  Apartment as OfficeIcon,
} from '@mui/icons-material';
import { OrchestratorEvent } from './OrchestratorEvent.jsx';
import { AgentEvent } from './AgentEvent.jsx';
import { PixelOffice } from './PixelOffice.jsx';
import { scrollToRef } from '../utils/helpers.jsx';

/**
 * InternalProcessDrawer component - Left drawer showing orchestrator and agent events
 * @param {object} props
 * @param {boolean} props.open - Whether drawer is open
 * @param {Array} props.orchestratorEvents - Array of orchestrator events
 * @param {object} props.agentEvents - Object of agent events by agent ID
 * @param {Set} props.currentAgents - Set of currently active agent IDs
 */
export const InternalProcessDrawer = ({ 
  open, 
  orchestratorEvents, 
  agentEvents, 
  currentAgents,
  isWorkflowDone,
  latestUserMessage 
}) => {
  const processEndRef = useRef(null);
  const [view, setView] = useState('office'); // 'office' | 'log'

  // Auto-scroll when events change (log view only)
  useEffect(() => {
    if (view === 'log') scrollToRef(processEndRef);
  }, [orchestratorEvents, agentEvents, view]);

  // Auto-switch to office view when agents start working
  useEffect(() => {
    if (currentAgents.size > 0 && view === 'log') {
      // Don't force-switch; let user stay in log if they chose it
    }
  }, [currentAgents.size]);

  return (
    <Drawer
      variant="persistent"
      anchor="left"
      open={open}
      sx={{
        width: open ? '50%' : 0,
        flexShrink: 0,
        '& .MuiDrawer-paper': {
          width: '50%',
          boxSizing: 'border-box',
          overflow: 'hidden',
        },
      }}
    >
      <Toolbar />
      {/* Header with view toggle */}
      <Box
        sx={{
          px: 2,
          py: 1,
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          borderBottom: '1px solid',
          borderColor: 'divider',
          flexShrink: 0,
        }}
      >
        <BrainIcon color="primary" fontSize="small" />
        <Typography variant="subtitle1" sx={{ fontWeight: 600, flex: 1 }}>
          Agent Activity
        </Typography>
        <ToggleButtonGroup
          value={view}
          exclusive
          onChange={(_, v) => v && setView(v)}
          size="small"
        >
          <Tooltip title="Pixel Office View">
            <ToggleButton value="office" sx={{ px: 1 }}>
              <OfficeIcon fontSize="small" />
            </ToggleButton>
          </Tooltip>
          <Tooltip title="Process Log">
            <ToggleButton value="log" sx={{ px: 1 }}>
              <LogIcon fontSize="small" />
            </ToggleButton>
          </Tooltip>
        </ToggleButtonGroup>
      </Box>

      {/* Pixel Office View */}
      {view === 'office' && (
        <Box sx={{ flex: 1, overflow: 'hidden', display: 'flex', flexDirection: 'column', p: 1 }}>
          <PixelOffice
            orchestratorEvents={orchestratorEvents}
            agentEvents={agentEvents}
            currentAgents={currentAgents}
            isWorkflowDone={isWorkflowDone}
            latestUserMessage={latestUserMessage}
          />
        </Box>
      )}

      {/* Process Log View */}
      {view === 'log' && (
      <Box sx={{ p: 2, overflow: 'auto', flex: 1 }}>
        <Divider sx={{ mb: 2 }} />

        {/* Orchestrator Events */}
        {orchestratorEvents.length > 0 && (
          <Accordion defaultExpanded>
            <AccordionSummary expandIcon={<ExpandMoreIcon />}>
              <Typography sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                <BrainIcon fontSize="small" color="primary" />
                Orchestrator ({orchestratorEvents.length})
              </Typography>
            </AccordionSummary>
            <AccordionDetails>
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                {orchestratorEvents.map((event, idx) => (
                  <OrchestratorEvent key={idx} event={event} />
                ))}
              </Box>
            </AccordionDetails>
          </Accordion>
        )}

        {/* Agent Events - Show messages in internal process */}
        {Object.entries(agentEvents)
          .filter(([agentId, agentData]) => agentData.showMessageInInternalProcess !== false)
          .map(([agentId, agentData]) => (
            <AgentEvent
              key={agentId}
              agentId={agentId}
              agentData={agentData}
              isActive={currentAgents.has(agentId)}
            />
          ))}

        {/* Tool Calls for agents that don't show messages */}
        {Object.entries(agentEvents)
          .filter(([agentId, agentData]) => 
            agentData.showMessageInInternalProcess === false && 
            agentData.toolCallsByTurn && 
            Object.keys(agentData.toolCallsByTurn).length > 0
          )
          .map(([agentId, agentData]) => (
            <Accordion key={agentId} defaultExpanded>
              <AccordionSummary expandIcon={<ExpandMoreIcon />}>
                <Typography sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                  🔧 Tool Calls
                </Typography>
              </AccordionSummary>
              <AccordionDetails>
                <Box>
                  {Object.entries(agentData.toolCallsByTurn)
                    .sort(([turnA], [turnB]) => Number(turnA) - Number(turnB))
                    .map(([turn, tools]) => (
                      <Box key={turn} sx={{ mb: 1 }}>
                        <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mb: 0.5 }}>
                          Turn {turn}:
                        </Typography>
                        <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap', ml: 1 }}>
                          {tools.map((tool, idx) => (
                            <Chip
                              key={idx}
                              label={`🔧 ${tool}`}
                              size="small"
                              variant="outlined"
                              color="info"
                            />
                          ))}
                        </Box>
                      </Box>
                    ))}
                </Box>
              </AccordionDetails>
            </Accordion>
          ))}

        <div ref={processEndRef} />
      </Box>
      )}
    </Drawer>
  );
};
