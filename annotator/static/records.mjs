// HoloAssist source rows and unreviewed teaching candidates. Never sent to the offline prelabeler.
export const records = {
 "printer": {
  "source": {
   "batch": "202301_2221_10fps",
   "videoMetadata": {
    "audio": {
     "codec": "aac",
     "bitrate": "70",
     "sample_rate": 48000,
     "stream": 0,
     "channels": {
      "raw": "mono",
      "value": 1
     }
    },
    "video": {
     "container": "mov",
     "bitrate": 1817,
     "stream": 0,
     "codec": "h264",
     "resolution": {
      "w": 896,
      "h": 504
     },
     "resolutionSquare": {
      "w": 896,
      "h": 504
     },
     "aspect": {
      "x": 16,
      "y": 9,
      "string": "16:9",
      "value": 1.7777777777777777
     },
     "rotate": 0,
     "fps": 29.97,
     "pixelString": "1:1",
     "pixel": 1
    },
    "duration": {
     "raw": "00:00:32.45",
     "seconds": 32
    }
   },
   "events": [
    {
     "id": 1,
     "label": "Narration",
     "start": 0.1,
     "type": "range",
     "attributes": {
      "Long form description": "The student lifts the paper stand. Next, the student grabs the paper stack and then, puts it inside the paper stand."
     },
     "end": 32.336
    },
    {
     "id": 2,
     "label": "Conversation",
     "start": 0.988,
     "type": "range",
     "attributes": {
      "Conversation Purpose": "instructor-start-conversation_describing high-level instruction",
      "sequence": "none",
      "Transcription": "We are now looking at the small printer.",
      "Transcription Confidence": "none"
     },
     "end": 3.301
    },
    {
     "id": 3,
     "label": "Conversation",
     "start": 3.414,
     "type": "range",
     "attributes": {
      "Conversation Purpose": "instructor-start-conversation_describing high-level instruction",
      "sequence": "none",
      "Transcription": "To start, please load some paper into the printer.",
      "Transcription Confidence": "none"
     },
     "end": 6.371
    },
    {
     "id": 4,
     "label": "Coarse grained action",
     "start": 5.5,
     "type": "range",
     "attributes": {
      "Action sentence": "The student loads the paper stack into the printer's paper stand.",
      "Verb": "load",
      "Noun": "paper_stack"
     },
     "end": 32.2
    },
    {
     "id": 6,
     "label": "Fine grained action",
     "start": 7.2,
     "type": "range",
     "attributes": {
      "Action Correctness": "Correct Action",
      "Incorrect Action Explanation": "none",
      "Incorrect Action Corrected by": "none",
      "Verb": "grab",
      "Adjective": "none",
      "Noun": "printer",
      "adverbial": "none"
     },
     "end": 8.147
    },
    {
     "id": 7,
     "label": "Fine grained action",
     "start": 8.206,
     "type": "range",
     "attributes": {
      "Action Correctness": "Wrong Action, corrected by student",
      "Incorrect Action Explanation": "The student attempt to open the paper stand.",
      "Incorrect Action Corrected by": "none",
      "Verb": "open",
      "Adjective": "none",
      "Noun": "paper_tray",
      "adverbial": "none"
     },
     "end": 9.704
    },
    {
     "id": 9,
     "label": "Fine grained action",
     "start": 10.182,
     "type": "range",
     "attributes": {
      "Action Correctness": "Correct Action",
      "Incorrect Action Explanation": "none",
      "Incorrect Action Corrected by": "none",
      "Verb": "lift",
      "Adjective": "none",
      "Noun": "paper_tray",
      "adverbial": "none"
     },
     "end": 11.151
    },
    {
     "id": 10,
     "label": "Fine grained action",
     "start": 11.244,
     "type": "range",
     "attributes": {
      "Action Correctness": "Wrong Action, corrected by student",
      "Incorrect Action Explanation": "The student drops the paper stand by accident.",
      "Incorrect Action Corrected by": "none",
      "Verb": "drop",
      "Adjective": "none",
      "Noun": "paper_tray",
      "adverbial": "none"
     },
     "end": 12.701
    },
    {
     "id": 11,
     "label": "Fine grained action",
     "start": 12.94,
     "type": "range",
     "attributes": {
      "Action Correctness": "Correct Action",
      "Incorrect Action Explanation": "none",
      "Incorrect Action Corrected by": "none",
      "Verb": "lift",
      "Adjective": "none",
      "Noun": "paper_tray",
      "adverbial": "none"
     },
     "end": 14.777
    },
    {
     "id": 12,
     "label": "Fine grained action",
     "start": 15.151,
     "type": "range",
     "attributes": {
      "Action Correctness": "Correct Action",
      "Incorrect Action Explanation": "none",
      "Incorrect Action Corrected by": "none",
      "Verb": "grab",
      "Adjective": "none",
      "Noun": "paper_stack",
      "adverbial": "none"
     },
     "end": 16.649
    },
    {
     "id": 13,
     "label": "Fine grained action",
     "start": 17.078,
     "type": "range",
     "attributes": {
      "Action Correctness": "Correct Action",
      "Incorrect Action Explanation": "none",
      "Incorrect Action Corrected by": "none",
      "Verb": "lift",
      "Adjective": "none",
      "Noun": "paper_stack",
      "adverbial": "none"
     },
     "end": 17.7
    },
    {
     "id": 14,
     "label": "Fine grained action",
     "start": 17.883,
     "type": "range",
     "attributes": {
      "Action Correctness": "Correct Action",
      "Incorrect Action Explanation": "none",
      "Incorrect Action Corrected by": "none",
      "Verb": "insert",
      "Adjective": "none",
      "Noun": "paper_stack",
      "adverbial": "none"
     },
     "end": 18.593
    },
    {
     "id": 15,
     "label": "Fine grained action",
     "start": 18.962,
     "type": "range",
     "attributes": {
      "Action Correctness": "Correct Action",
      "Incorrect Action Explanation": "none",
      "Incorrect Action Corrected by": "none",
      "Verb": "align",
      "Adjective": "none",
      "Noun": "paper_stack",
      "adverbial": "none"
     },
     "end": 21.8
    },
    {
     "id": 16,
     "label": "Conversation",
     "start": 22.1,
     "type": "range",
     "attributes": {
      "Conversation Purpose": "instructor-start-conversation_follow-up instruction",
      "sequence": "none",
      "Transcription": "Please make sure that the paper is well in plat, place while using the small blue thing that's on the left of the paper under that gray part.",
      "Transcription Confidence": "none"
     },
     "end": 31.8
    },
    {
     "id": 18,
     "label": "Fine grained action",
     "start": 27.1,
     "type": "range",
     "attributes": {
      "Action Correctness": "Correct Action",
      "Incorrect Action Explanation": "none",
      "Incorrect Action Corrected by": "none",
      "Verb": "grab",
      "Adjective": "none",
      "Noun": "paper_stack",
      "adverbial": "none"
     },
     "end": 27.7
    }
   ],
   "taskId": "63dadfbaeddc9fceaae375ea",
   "taskType": "setup small printer",
   "video_name": "z091-july-08-22-printer_small"
  },
  "hierarchy": {
   "schema_version": "hierarchical-execution-dag-v2",
   "provenance": "offline_source_reconstruction",
   "structure_note": "HoloAssist provides one coarse event #4 covering the entire demonstration, not the internal workflow subtasks. The three derived subtask candidates group seven logical fine-grained steps into preparation, loading/alignment, and guide adjustment; all are unreviewed and are not additional original coarse labels. Events 9 and 11 are evidence spans within the single continuous F9 step, not separate attempts; F9 remains in progress across the intermediate drop until its final evidence ends. Wrong actions are deviations linked to suggested assistant prompts, not procedure steps. Dependencies and the single success path are unreviewed candidates. Within each subtask tree, step and AND/OR nodes alternate, and equal step levels are parallel. The ordered subtask sequence represents group-level prerequisites; this complete structure is not the online goal-time plan.",
   "source_coarse_events": [
    {
     "source_event_id": 4,
     "label": "Coarse grained action",
     "start": 5.5,
     "end": 32.2,
     "attributes": {
      "Action sentence": "The student loads the paper stack into the printer's paper stand.",
      "Verb": "load",
      "Noun": "paper_stack"
     },
     "instruction": "The student loads the paper stack into the printer's paper stand."
    }
   ],
   "multimodal_prompt_spec": {
    "schema_version": "multimodal-assistant-cue-v1",
    "candidate_modalities": [
     "point",
     "arrow"
    ],
    "selection_policy": "select_one_modality_and_parameters",
    "coordinate_space": "normalized_xy",
    "coordinate_origin": "top_left",
    "radius_reference": "frame_width",
    "generator_provenance": "rule_based_common_sense_demo"
   },
   "subtasks": [
    {
     "id": "S_PREP",
     "label": "Derived subtask candidate",
     "provenance": "trial_subtask_candidate",
     "instruction": "Prepare and stabilize the rear paper support",
     "source_event_ids": [
      6,
      9,
      11
     ],
     "guidance_event_ids": [],
     "start": 7.2,
     "end": 14.777,
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "id": "S_LOAD",
     "label": "Derived subtask candidate",
     "provenance": "trial_subtask_candidate",
     "instruction": "Insert and align the paper stack in the support",
     "source_event_ids": [
      12,
      13,
      14,
      15
     ],
     "guidance_event_ids": [],
     "start": 15.151,
     "end": 21.8,
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "id": "S_GUIDE",
     "label": "Derived subtask candidate",
     "provenance": "trial_subtask_candidate",
     "instruction": "Position the blue paper guide against the paper stack",
     "source_event_ids": [
      18
     ],
     "guidance_event_ids": [
      16
     ],
     "start": 27.1,
     "end": 27.7,
     "review": {
      "status": "unreviewed"
     }
    }
   ],
   "steps": [
    {
     "id": "F6",
     "parent_subtask_id": "S_PREP",
     "source_event_ids": [
      6
     ],
     "label": "Fine grained action",
     "instruction": "grab printer",
     "start": 7.2,
     "end": 8.147,
     "evidence_events": [
      {
       "source_event_id": 6,
       "label": "Fine grained action",
       "start": 7.2,
       "end": 8.147,
       "attributes": {
        "Action Correctness": "Correct Action",
        "Incorrect Action Explanation": "none",
        "Incorrect Action Corrected by": "none",
        "Verb": "grab",
        "Adjective": "none",
        "Noun": "printer",
        "adverbial": "none"
       }
      }
     ],
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "id": "F9",
     "parent_subtask_id": "S_PREP",
     "source_event_ids": [
      9,
      11
     ],
     "label": "Fine grained action",
     "instruction": "lift paper_tray",
     "start": 10.182,
     "end": 14.777,
     "evidence_events": [
      {
       "source_event_id": 9,
       "label": "Fine grained action",
       "start": 10.182,
       "end": 11.151,
       "attributes": {
        "Action Correctness": "Correct Action",
        "Incorrect Action Explanation": "none",
        "Incorrect Action Corrected by": "none",
        "Verb": "lift",
        "Adjective": "none",
        "Noun": "paper_tray",
        "adverbial": "none"
       }
      },
      {
       "source_event_id": 11,
       "label": "Fine grained action",
       "start": 12.94,
       "end": 14.777,
       "attributes": {
        "Action Correctness": "Correct Action",
        "Incorrect Action Explanation": "none",
        "Incorrect Action Corrected by": "none",
        "Verb": "lift",
        "Adjective": "none",
        "Noun": "paper_tray",
        "adverbial": "none"
       }
      }
     ],
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "id": "F12",
     "parent_subtask_id": "S_LOAD",
     "source_event_ids": [
      12
     ],
     "label": "Fine grained action",
     "instruction": "grab paper_stack",
     "start": 15.151,
     "end": 16.649,
     "evidence_events": [
      {
       "source_event_id": 12,
       "label": "Fine grained action",
       "start": 15.151,
       "end": 16.649,
       "attributes": {
        "Action Correctness": "Correct Action",
        "Incorrect Action Explanation": "none",
        "Incorrect Action Corrected by": "none",
        "Verb": "grab",
        "Adjective": "none",
        "Noun": "paper_stack",
        "adverbial": "none"
       }
      }
     ],
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "id": "F13",
     "parent_subtask_id": "S_LOAD",
     "source_event_ids": [
      13
     ],
     "label": "Fine grained action",
     "instruction": "lift paper_stack",
     "start": 17.078,
     "end": 17.7,
     "evidence_events": [
      {
       "source_event_id": 13,
       "label": "Fine grained action",
       "start": 17.078,
       "end": 17.7,
       "attributes": {
        "Action Correctness": "Correct Action",
        "Incorrect Action Explanation": "none",
        "Incorrect Action Corrected by": "none",
        "Verb": "lift",
        "Adjective": "none",
        "Noun": "paper_stack",
        "adverbial": "none"
       }
      }
     ],
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "id": "F14",
     "parent_subtask_id": "S_LOAD",
     "source_event_ids": [
      14
     ],
     "label": "Fine grained action",
     "instruction": "insert paper_stack",
     "start": 17.883,
     "end": 18.593,
     "evidence_events": [
      {
       "source_event_id": 14,
       "label": "Fine grained action",
       "start": 17.883,
       "end": 18.593,
       "attributes": {
        "Action Correctness": "Correct Action",
        "Incorrect Action Explanation": "none",
        "Incorrect Action Corrected by": "none",
        "Verb": "insert",
        "Adjective": "none",
        "Noun": "paper_stack",
        "adverbial": "none"
       }
      }
     ],
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "id": "F15",
     "parent_subtask_id": "S_LOAD",
     "source_event_ids": [
      15
     ],
     "label": "Fine grained action",
     "instruction": "align paper_stack",
     "start": 18.962,
     "end": 21.8,
     "evidence_events": [
      {
       "source_event_id": 15,
       "label": "Fine grained action",
       "start": 18.962,
       "end": 21.8,
       "attributes": {
        "Action Correctness": "Correct Action",
        "Incorrect Action Explanation": "none",
        "Incorrect Action Corrected by": "none",
        "Verb": "align",
        "Adjective": "none",
        "Noun": "paper_stack",
        "adverbial": "none"
       }
      }
     ],
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "id": "F18",
     "parent_subtask_id": "S_GUIDE",
     "source_event_ids": [
      18
     ],
     "label": "Fine grained action",
     "instruction": "grab paper_stack",
     "start": 27.1,
     "end": 27.7,
     "evidence_events": [
      {
       "source_event_id": 18,
       "label": "Fine grained action",
       "start": 27.1,
       "end": 27.7,
       "attributes": {
        "Action Correctness": "Correct Action",
        "Incorrect Action Explanation": "none",
        "Incorrect Action Corrected by": "none",
        "Verb": "grab",
        "Adjective": "none",
        "Noun": "paper_stack",
        "adverbial": "none"
       }
      }
     ],
     "review": {
      "status": "unreviewed"
     }
    }
   ],
   "deviations": [
    {
     "id": "D7",
     "target_step_id": "F9",
     "source_event_id": 7,
     "label": "Fine grained action",
     "start": 8.206,
     "end": 9.704,
     "attributes": {
      "Action Correctness": "Wrong Action, corrected by student",
      "Incorrect Action Explanation": "The student attempt to open the paper stand.",
      "Incorrect Action Corrected by": "none",
      "Verb": "open",
      "Adjective": "none",
      "Noun": "paper_tray",
      "adverbial": "none"
     },
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "id": "D10",
     "target_step_id": "F9",
     "source_event_id": 10,
     "label": "Fine grained action",
     "start": 11.244,
     "end": 12.701,
     "attributes": {
      "Action Correctness": "Wrong Action, corrected by student",
      "Incorrect Action Explanation": "The student drops the paper stand by accident.",
      "Incorrect Action Corrected by": "none",
      "Verb": "drop",
      "Adjective": "none",
      "Noun": "paper_tray",
      "adverbial": "none"
     },
     "review": {
      "status": "unreviewed"
     }
    }
   ],
   "assistant_prompts": [
    {
     "id": "P7",
     "trigger_deviation_id": "D7",
     "target_step_id": "F9",
     "available_at": 9.704,
     "suggested_message": "Lift and stabilize the rear paper support instead of opening the paper tray.",
     "recovery_event_ids": [
      9
     ],
     "provenance": "trial_assistant_candidate",
     "observed_in_source_conversation": false,
     "multimodal_cue": {
      "modality": "arrow",
      "frame_time": 9.704,
      "display_until": 11.151,
      "coordinate_space": "normalized_xy",
      "coordinate_origin": "top_left",
      "target": "rear_paper_support",
      "parameters": {
       "x1": 0.82,
       "y1": 0.38,
       "x2": 0.61,
       "y2": 0.72,
       "stroke_width": 5,
       "color": "#e5483f"
      },
      "rationale": "An arrow localizes the rear support and gives the performer a clear target for the corrective lift.",
      "selection_provenance": "rule_based_common_sense_demo",
      "review": {
       "status": "unreviewed"
      }
     },
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "id": "P10",
     "trigger_deviation_id": "D10",
     "target_step_id": "F9",
     "available_at": 12.701,
     "suggested_message": "The paper support was dropped. Lift and stabilize it again before loading the paper.",
     "recovery_event_ids": [
      11
     ],
     "provenance": "trial_assistant_candidate",
     "observed_in_source_conversation": false,
     "multimodal_cue": {
      "modality": "point",
      "frame_time": 12.701,
      "display_until": 14.777,
      "coordinate_space": "normalized_xy",
      "coordinate_origin": "top_left",
      "target": "dropped_rear_paper_support",
      "parameters": {
       "x": 0.515,
       "y": 0.736,
       "radius": 0.016,
       "color": "#e5483f"
      },
      "rationale": "A red point marks the dropped support without implying a motion trajectory; the text already explains the required recovery.",
      "selection_provenance": "rule_based_common_sense_demo",
      "review": {
       "status": "unreviewed"
      }
     },
     "review": {
      "status": "unreviewed"
     }
    }
   ],
   "membership_edges": [
    [
     "S_PREP",
     "F6"
    ],
    [
     "S_PREP",
     "F9"
    ],
    [
     "S_LOAD",
     "F12"
    ],
    [
     "S_LOAD",
     "F13"
    ],
    [
     "S_LOAD",
     "F14"
    ],
    [
     "S_LOAD",
     "F15"
    ],
    [
     "S_GUIDE",
     "F18"
    ]
   ],
   "dependency_edges": [
    {
     "from": "F6",
     "to": "F9",
     "type": "prerequisite",
     "rationale": "In this demonstration, the performer stabilizes the printer before lifting its rear support.",
     "confidence": "medium",
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "from": "F9",
     "to": "F14",
     "type": "prerequisite",
     "rationale": "The rear support must be upright and stable before the paper can be inserted; the drop is a deviation within ongoing F9 and must be corrected before F14.",
     "confidence": "high",
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "from": "F12",
     "to": "F13",
     "type": "prerequisite",
     "rationale": "The paper stack must be grasped before it can be lifted for loading.",
     "confidence": "high",
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "from": "F13",
     "to": "F14",
     "type": "prerequisite",
     "rationale": "The stack must be lifted before it can be inserted into the support.",
     "confidence": "high",
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "from": "F14",
     "to": "F15",
     "type": "prerequisite",
     "rationale": "The paper must be inside the support before its edges can be aligned there.",
     "confidence": "high",
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "from": "F14",
     "to": "F18",
     "type": "prerequisite",
     "rationale": "The paper must be present before the guide can be positioned against it; the fine label itself remains grab paper_stack.",
     "confidence": "medium",
     "review": {
      "status": "unreviewed"
     }
    }
   ],
   "step_conditions": [
    {
     "step_id": "F9",
     "operator": "all_of",
     "required_step_ids": [
      "F6"
     ],
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "step_id": "F14",
     "operator": "all_of",
     "required_step_ids": [
      "F9",
      "F13"
     ],
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "step_id": "F13",
     "operator": "all_of",
     "required_step_ids": [
      "F12"
     ],
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "step_id": "F15",
     "operator": "all_of",
     "required_step_ids": [
      "F14"
     ],
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "step_id": "F18",
     "operator": "all_of",
     "required_step_ids": [
      "F14"
     ],
     "review": {
      "status": "unreviewed"
     }
    }
   ],
   "success_condition": {
    "operator": "all_of",
    "paths": [
     {
      "id": "R_MAIN",
      "label": "完整装纸与导向调整",
      "required_step_ids": [
       "F6",
       "F9",
       "F12",
       "F13",
       "F14",
       "F15",
       "F18"
      ],
      "review": {
       "status": "unreviewed"
      }
     }
    ],
    "review": {
     "status": "unreviewed"
    }
   },
   "execution_tree": {
    "schema_version": "subtask-step-logic-tree-v2",
    "subtask_sequence": [
     "S_PREP",
     "S_LOAD",
     "S_GUIDE"
    ],
    "trees": [
     {
      "subtask_id": "S_PREP",
      "root_step_ids": [
       "F6"
      ],
      "nodes": [
       {
        "id": "F6",
        "kind": "step",
        "step_id": "F6",
        "child_logic_ids": [
         "G9"
        ]
       },
       {
        "id": "F9",
        "kind": "step",
        "step_id": "F9",
        "child_logic_ids": []
       },
       {
        "id": "G9",
        "kind": "logic",
        "operator": "all_of",
        "input_step_ids": [
         "F6"
        ],
        "child_step_ids": [
         "F9"
        ],
        "review": {
         "status": "unreviewed"
        }
       }
      ],
      "review": {
       "status": "unreviewed"
      }
     },
     {
      "subtask_id": "S_LOAD",
      "root_step_ids": [
       "F12"
      ],
      "nodes": [
       {
        "id": "F12",
        "kind": "step",
        "step_id": "F12",
        "child_logic_ids": [
         "G13"
        ]
       },
       {
        "id": "F13",
        "kind": "step",
        "step_id": "F13",
        "child_logic_ids": [
         "G14"
        ]
       },
       {
        "id": "F14",
        "kind": "step",
        "step_id": "F14",
        "child_logic_ids": [
         "G15"
        ]
       },
       {
        "id": "F15",
        "kind": "step",
        "step_id": "F15",
        "child_logic_ids": []
       },
       {
        "id": "G13",
        "kind": "logic",
        "operator": "all_of",
        "input_step_ids": [
         "F12"
        ],
        "child_step_ids": [
         "F13"
        ],
        "review": {
         "status": "unreviewed"
        }
       },
       {
        "id": "G14",
        "kind": "logic",
        "operator": "all_of",
        "input_step_ids": [
         "F13"
        ],
        "child_step_ids": [
         "F14"
        ],
        "review": {
         "status": "unreviewed"
        }
       },
       {
        "id": "G15",
        "kind": "logic",
        "operator": "all_of",
        "input_step_ids": [
         "F14"
        ],
        "child_step_ids": [
         "F15"
        ],
        "review": {
         "status": "unreviewed"
        }
       }
      ],
      "review": {
       "status": "unreviewed"
      }
     },
     {
      "subtask_id": "S_GUIDE",
      "root_step_ids": [
       "F18"
      ],
      "nodes": [
       {
        "id": "F18",
        "kind": "step",
        "step_id": "F18",
        "child_logic_ids": []
       }
      ],
      "review": {
       "status": "unreviewed"
      }
     }
    ],
    "review": {
     "status": "unreviewed"
    }
   },
   "review": {
    "status": "unreviewed"
   }
  },
  "versions": [
   {
    "id": "G0",
    "effective_at": 0,
    "trigger": "goal_received",
    "provenance": "goal_prior",
    "source_note": "Uses only the setup-small-printer goal, the initial visible printer, and generic paper-loading knowledge; no later events or narration.",
    "nodes": [
     {
      "id": "A1",
      "group": "Prepare paper input",
      "instruction": "Raise and stabilize the rear paper support",
      "completion_criterion": "The rear paper support remains upright and ready to hold the paper stack."
     },
     {
      "id": "A2",
      "group": "Load paper",
      "instruction": "Insert and align the paper stack in the paper support",
      "completion_criterion": "The paper stack sits in the support with its edges aligned."
     }
    ],
    "edges": [
     [
      "A1",
      "A2"
     ]
    ],
    "review": {
     "status": "unreviewed"
    }
   },
   {
    "id": "G1",
    "effective_at": 31.8,
    "trigger": "instructor_guidance",
    "provenance": "provided_instruction",
    "source_event_id": 16,
    "source_note": "The follow-up instruction is treated as available at the conversation end, avoiding use of its full transcript at 22.1 s.",
    "nodes": [
     {
      "id": "A1",
      "group": "Prepare paper input",
      "instruction": "Raise and stabilize the rear paper support",
      "completion_criterion": "The rear paper support remains upright and ready to hold the paper stack."
     },
     {
      "id": "A2",
      "group": "Load paper",
      "instruction": "Insert and align the paper stack in the paper support",
      "completion_criterion": "The paper stack sits in the support with its edges aligned."
     },
     {
      "id": "A3",
      "group": "Load paper",
      "instruction": "Position the blue paper guide against the paper stack",
      "completion_criterion": "The blue guide on the left is adjacent to the stack and holds it in place without buckling the paper."
     }
    ],
    "edges": [
     [
      "A1",
      "A2"
     ],
     [
      "A2",
      "A3"
     ]
    ],
    "review": {
     "status": "unreviewed"
    }
   }
  ],
  "updates": [
   {
    "id": "U1",
    "time": 8.147,
    "graph_version": "G0",
    "node_id": "A1",
    "state": "in_progress",
    "source_event_ids": [
     6
    ],
    "evidence": {
     "type": "video",
     "window": [
      7.2,
      8.147
     ],
     "description": "The performer places both hands on the printer and begins manipulating the paper-support area.",
     "confidence": "medium"
    },
    "review": {
     "status": "unreviewed"
    }
   },
   {
    "id": "U2",
    "time": 11.151,
    "graph_version": "G0",
    "node_id": "A1",
    "state": "complete",
    "source_event_ids": [
     9
    ],
    "evidence": {
     "type": "video",
     "window": [
      10.182,
      11.151
     ],
     "description": "The rear paper support is visibly raised into an upright position.",
     "confidence": "high"
    },
    "review": {
     "status": "unreviewed"
    }
   },
   {
    "id": "U3",
    "time": 12.701,
    "graph_version": "G0",
    "node_id": "A1",
    "state": "in_progress",
    "source_event_ids": [
     10
    ],
    "invalidates_previous": true,
    "invalidation_reason": "The support was accidentally dropped and no longer remained upright, so the prior completion no longer holds.",
    "evidence": {
     "type": "video",
     "window": [
      11.244,
      12.701
     ],
     "description": "The raised support falls back down after the accidental drop; it must be raised again.",
     "confidence": "high"
    },
    "review": {
     "status": "unreviewed"
    }
   },
   {
    "id": "U4",
    "time": 14.777,
    "graph_version": "G0",
    "node_id": "A1",
    "state": "complete",
    "source_event_ids": [
     11
    ],
    "evidence": {
     "type": "video",
     "window": [
      12.94,
      14.777
     ],
     "description": "The performer raises the support again; it is visibly upright and stable enough to receive paper.",
     "confidence": "high"
    },
    "review": {
     "status": "unreviewed"
    }
   },
   {
    "id": "U5",
    "time": 16.649,
    "graph_version": "G0",
    "node_id": "A2",
    "state": "in_progress",
    "source_event_ids": [
     12
    ],
    "evidence": {
     "type": "video",
     "window": [
      15.151,
      16.649
     ],
     "description": "The performer grabs the paper stack in preparation for loading it.",
     "confidence": "medium"
    },
    "review": {
     "status": "unreviewed"
    }
   },
   {
    "id": "U6",
    "time": 21.8,
    "graph_version": "G0",
    "node_id": "A2",
    "state": "complete",
    "source_event_ids": [
     14,
     15
    ],
    "evidence": {
     "type": "video",
     "window": [
      17.883,
      21.8
     ],
     "description": "The stack is inserted into the upright support and adjusted; the final frame shows it seated with aligned edges.",
     "confidence": "high"
    },
    "review": {
     "status": "unreviewed"
    }
   },
   {
    "id": "U7",
    "time": 31.8,
    "graph_version": "G1",
    "node_id": "A3",
    "state": "complete",
    "source_event_ids": [
     18
    ],
    "evidence": {
     "type": "video",
     "window": [
      27.1,
      27.7
     ],
     "description": "Historical evidence available by 31.8 s: the left hand adjusts the narrow blue guide beside the left edge of the stack while the right hand supports the paper.",
     "confidence": "medium"
    },
    "review": {
     "status": "unreviewed"
    }
   }
  ],
  "issues": [
   {
    "time": 8.206,
    "type": "mistaken_action",
    "node_ids": [
     "A1"
    ],
    "source_event_ids": [
     7
    ],
    "description": "The official annotation marks an attempt to open the paper tray/support as a wrong action corrected by the performer; it is not treated as completion evidence.",
    "review": {
     "status": "unreviewed"
    }
   },
   {
    "time": 11.244,
    "type": "accidental_drop_and_recovery",
    "node_ids": [
     "A1"
    ],
    "source_event_ids": [
     10,
     11
    ],
    "description": "The support is dropped and then raised again. The drop explicitly invalidates the earlier completion; the second lift is a later recovery observation.",
    "review": {
     "status": "unreviewed"
    }
   },
   {
    "time": 22.1,
    "type": "completion_requires_review",
    "node_ids": [
     "A2",
     "A3"
    ],
    "source_event_ids": [
     16
    ],
    "description": "The instructor asks for placement verification and use of the blue guide. A2 remains a completion candidate, while A3 is added only when the full instruction ends at 31.8 s.",
    "review": {
     "status": "unreviewed"
    }
   },
   {
    "time": 0,
    "type": "timeline_difference",
    "node_ids": [],
    "description": "Actual MP4 duration is 32.332 s, narration ends at 32.336 s, and source metadata reports approximately 32.45 s. The actual MP4 timeline is used without stretching.",
    "review": {
     "status": "unreviewed"
    }
   },
   {
    "time": 0,
    "type": "review_scope_limit",
    "node_ids": [],
    "description": "Visual review used sparse keyframes and targeted full-resolution frames, not every frame. Conversation transcripts are preserved source metadata; audio was not independently reviewed.",
    "review": {
     "status": "unreviewed"
    }
   },
   {
    "time": 27.7,
    "type": "fine_detail_requires_review",
    "node_ids": [
     "A3"
    ],
    "source_event_ids": [
     18
    ],
    "description": "The blue-guide adjustment is visible but small in the frame; A3 completion is medium-confidence and should be checked in the playable video before confirmation.",
    "review": {
     "status": "unreviewed"
    }
   }
  ]
 },
 "coffee": {
  "source": {
   "batch": "202301_2221_10fps",
   "videoMetadata": {
    "audio": {
     "codec": "aac",
     "bitrate": "69",
     "sample_rate": 48000,
     "stream": 0,
     "channels": {
      "raw": "mono",
      "value": 1
     }
    },
    "video": {
     "container": "mov",
     "bitrate": 2658,
     "stream": 0,
     "codec": "h264",
     "resolution": {
      "w": 896,
      "h": 504
     },
     "resolutionSquare": {
      "w": 896,
      "h": 504
     },
     "aspect": {
      "x": 16,
      "y": 9,
      "string": "16:9",
      "value": 1.7777777777777777
     },
     "rotate": 0,
     "fps": 23.84,
     "pixelString": "1:1",
     "pixel": 1
    },
    "duration": {
     "raw": "00:01:05.56",
     "seconds": 65
    }
   },
   "events": [
    {
     "id": 2,
     "label": "Conversation",
     "start": 0.019,
     "type": "range",
     "attributes": {
      "Conversation Purpose": "student-start-conversation_other",
      "Transcription": "Please wait.",
      "Conversation Purpose -- Other": "none"
     },
     "end": 1.655
    },
    {
     "id": 1,
     "label": "Narration",
     "start": 0.09019655946148256,
     "type": "range",
     "attributes": {
      "Long form description": "The student takes a while to start the task, and when he is ready he pours water into the water container. then he grabs a capsule and inserts it into the machine. Later, he presses the green button to make coffee. The video ends."
     },
     "end": 64.09019655946148
    },
    {
     "id": 3,
     "label": "Conversation",
     "start": 2.064,
     "type": "range",
     "attributes": {
      "Conversation Purpose": "instructor-reply-to-student_other",
      "sequence": "none",
      "Transcription": "Yeah get it.",
      "Transcription Confidence": "none"
     },
     "end": 3.502
    },
    {
     "id": 4,
     "label": "Conversation",
     "start": 4.011,
     "type": "range",
     "attributes": {
      "Conversation Purpose": "student-start-conversation_other",
      "sequence": "none",
      "Transcription": "Just I have a turn it on and off, That's it.",
      "Transcription Confidence": "none",
      "Conversation Purpose -- Other": "none"
     },
     "end": 6.4
    },
    {
     "id": 5,
     "label": "Conversation",
     "start": 8.223,
     "type": "range",
     "attributes": {
      "Conversation Purpose": "student-start-conversation_ask questions",
      "sequence": "none",
      "Transcription": "Okay, what do I do?",
      "Transcription Confidence": "none",
      "Conversation Purpose -- Other": "Affirmation"
     },
     "end": 9.8
    },
    {
     "id": 7,
     "label": "Conversation",
     "start": 9.608,
     "type": "range",
     "attributes": {
      "Conversation Purpose": "instructor-start-conversation_describing high-level instruction",
      "sequence": "none",
      "Transcription": "Add water",
      "Transcription Confidence": "none"
     },
     "end": 10.617
    },
    {
     "id": 8,
     "label": "Coarse grained action",
     "start": 10.845,
     "type": "range",
     "attributes": {
      "Action sentence": "The student pours water into the water container.",
      "Verb": "load",
      "Adjective": "none",
      "Noun": "water"
     },
     "end": 23.2
    },
    {
     "id": 11,
     "label": "Conversation",
     "start": 11.037,
     "type": "range",
     "attributes": {
      "Conversation Purpose": "student-start-conversation_other",
      "sequence": "none",
      "Transcription": "Add water",
      "Transcription Confidence": "none",
      "Conversation Purpose -- Other": "none"
     },
     "end": 12.028
    },
    {
     "id": 10,
     "label": "Fine grained action",
     "start": 11.927,
     "type": "range",
     "attributes": {
      "Action Correctness": "Correct Action",
      "Incorrect Action Explanation": "none",
      "Incorrect Action Corrected by": "none",
      "Verb": "grab",
      "Adjective": "none",
      "Noun": "lid",
      "adverbial": "none"
     },
     "end": 12.451
    },
    {
     "id": 12,
     "label": "Fine grained action",
     "start": 12.503,
     "type": "range",
     "attributes": {
      "Action Correctness": "Correct Action",
      "Incorrect Action Explanation": "none",
      "Incorrect Action Corrected by": "none",
      "Verb": "open",
      "Adjective": "none",
      "Noun": "lid",
      "adverbial": "none"
     },
     "end": 13.545
    },
    {
     "id": 13,
     "label": "Fine grained action",
     "start": 14.069,
     "type": "range",
     "attributes": {
      "Action Correctness": "Correct Action",
      "Incorrect Action Explanation": "none",
      "Incorrect Action Corrected by": "none",
      "Verb": "grab",
      "Adjective": "none",
      "Noun": "glass",
      "adverbial": "none"
     },
     "end": 14.6
    },
    {
     "id": 15,
     "label": "Fine grained action",
     "start": 16.2,
     "type": "range",
     "attributes": {
      "Action Correctness": "Correct Action",
      "Incorrect Action Explanation": "none",
      "Incorrect Action Corrected by": "none",
      "Verb": "pour",
      "Adjective": "none",
      "Noun": "water",
      "adverbial": "none"
     },
     "end": 18.811
    },
    {
     "id": 17,
     "label": "Fine grained action",
     "start": 19.072,
     "type": "range",
     "attributes": {
      "Action Correctness": "Correct Action",
      "Incorrect Action Explanation": "none",
      "Incorrect Action Corrected by": "none",
      "Verb": "place",
      "Adjective": "none",
      "Noun": "cup",
      "adverbial": "none"
     },
     "end": 20.2
    },
    {
     "id": 16,
     "label": "Conversation",
     "start": 19.289,
     "type": "range",
     "attributes": {
      "Conversation Purpose": "student-start-conversation_ask questions",
      "Transcription": "Okay, then?",
      "Conversation Purpose -- Other": "Affirmation"
     },
     "end": 23.9
    },
    {
     "id": 20,
     "label": "Coarse grained action",
     "start": 25.1,
     "type": "range",
     "attributes": {
      "Action sentence": "The student insert the capsule in the capsule coffee machine.",
      "Verb": "insert",
      "Noun": "coffee_capsule"
     },
     "end": 43
    },
    {
     "id": 21,
     "label": "Conversation",
     "start": 26.434,
     "type": "range",
     "attributes": {
      "Conversation Purpose": "instructor-start-conversation_describing high-level instruction",
      "Transcription": "Take the capsule."
     },
     "end": 28.433
    },
    {
     "id": 23,
     "label": "Fine grained action",
     "start": 27.1,
     "type": "range",
     "attributes": {
      "Action Correctness": "Correct Action",
      "Incorrect Action Explanation": "none",
      "Incorrect Action Corrected by": "none",
      "Verb": "grab",
      "Adjective": "top",
      "Noun": "lever",
      "adverbial": "none"
     },
     "end": 27.917
    },
    {
     "id": 24,
     "label": "Fine grained action",
     "start": 27.987,
     "type": "range",
     "attributes": {
      "Action Correctness": "Wrong Action, corrected by instructor verbally",
      "Incorrect Action Explanation": "The student tries to lift the lever but the instructor tells to take a capsule first.",
      "Incorrect Action Corrected by": "45",
      "Verb": "lift",
      "Adjective": "none",
      "Noun": "lever",
      "adverbial": "none"
     },
     "end": 28.617
    },
    {
     "id": 25,
     "label": "Fine grained action",
     "start": 28.996,
     "type": "range",
     "attributes": {
      "Action Correctness": "Correct Action",
      "Incorrect Action Explanation": "none",
      "Incorrect Action Corrected by": "none",
      "Verb": "grab",
      "Adjective": "none",
      "Noun": "coffee_capsule",
      "adverbial": "none"
     },
     "end": 30.95
    },
    {
     "id": 26,
     "label": "Fine grained action",
     "start": 31.097,
     "type": "range",
     "attributes": {
      "Action Correctness": "Correct Action",
      "Incorrect Action Explanation": "none",
      "Incorrect Action Corrected by": "none",
      "Verb": "lift",
      "Adjective": "none",
      "Noun": "coffee_capsule",
      "adverbial": "none"
     },
     "end": 32.933
    },
    {
     "id": 27,
     "label": "Conversation",
     "start": 31.503,
     "type": "range",
     "attributes": {
      "Conversation Purpose": "instructor-start-conversation_follow-up instruction",
      "Transcription": "Now we have to put the capsule."
     },
     "end": 33.264
    },
    {
     "id": 28,
     "label": "Fine grained action",
     "start": 33.162,
     "type": "range",
     "attributes": {
      "Action Correctness": "Correct Action",
      "Incorrect Action Explanation": "none",
      "Incorrect Action Corrected by": "none",
      "Verb": "lift",
      "Adjective": "top",
      "Noun": "lever",
      "adverbial": "none"
     },
     "end": 34.4
    },
    {
     "id": 30,
     "label": "Conversation",
     "start": 35.025,
     "type": "range",
     "attributes": {
      "Conversation Purpose": "student-start-conversation_other",
      "Transcription": "Surely.",
      "Conversation Purpose -- Other": "none"
     },
     "end": 35.375
    },
    {
     "id": 29,
     "label": "Fine grained action",
     "start": 35.2,
     "type": "range",
     "attributes": {
      "Action Correctness": "Correct Action",
      "Incorrect Action Explanation": "none",
      "Incorrect Action Corrected by": "none",
      "Verb": "place",
      "Adjective": "none",
      "Noun": "coffee_capsule",
      "adverbial": "none"
     },
     "end": 38.7
    },
    {
     "id": 33,
     "label": "Fine grained action",
     "start": 40.1,
     "type": "range",
     "attributes": {
      "Action Correctness": "Correct Action",
      "Incorrect Action Explanation": "none",
      "Incorrect Action Corrected by": "none",
      "Verb": "close",
      "Adjective": "none",
      "Noun": "lever",
      "adverbial": "none"
     },
     "end": 42.5
    },
    {
     "id": 34,
     "label": "Conversation",
     "start": 42.2,
     "type": "range",
     "attributes": {
      "Conversation Purpose": "instructor-start-conversation_confirming the previous action",
      "Transcription": "Close it."
     },
     "end": 43.419
    },
    {
     "id": 36,
     "label": "Conversation",
     "start": 43.1,
     "type": "range",
     "attributes": {
      "Conversation Purpose": "student-start-conversation_other",
      "Transcription": "Mhm.",
      "Conversation Purpose -- Other": "none"
     },
     "end": 43.5
    },
    {
     "id": 35,
     "label": "Coarse grained action",
     "start": 43.3,
     "type": "range",
     "attributes": {
      "Action sentence": "The student makes a cup of coffee.",
      "Verb": "make",
      "Noun": "coffee"
     },
     "end": 65.2
    },
    {
     "id": 39,
     "label": "Conversation",
     "start": 46.1,
     "type": "range",
     "attributes": {
      "Conversation Purpose": "instructor-start-conversation_follow-up instruction",
      "Transcription": "And now a cup of glass"
     },
     "end": 47.329
    },
    {
     "id": 40,
     "label": "Fine grained action",
     "start": 46.1,
     "type": "range",
     "attributes": {
      "Action Correctness": "Correct Action",
      "Incorrect Action Explanation": "none",
      "Incorrect Action Corrected by": "none",
      "Verb": "grab",
      "Adjective": "none",
      "Noun": "drip_tray",
      "adverbial": "none"
     },
     "end": 46.7
    },
    {
     "id": 42,
     "label": "Conversation",
     "start": 48.1,
     "type": "range",
     "attributes": {
      "Conversation Purpose": "instructor-start-conversation_confirming the previous action",
      "Transcription": "Yeah."
     },
     "end": 49.873
    },
    {
     "id": 43,
     "label": "Fine grained action",
     "start": 48.1,
     "type": "range",
     "attributes": {
      "Action Correctness": "Correct Action",
      "Incorrect Action Explanation": "none",
      "Incorrect Action Corrected by": "none",
      "Verb": "hold",
      "Adjective": "none",
      "Noun": "drip_tray",
      "adverbial": "none"
     },
     "end": 49.817
    },
    {
     "id": 46,
     "label": "Fine grained action",
     "start": 49.936,
     "type": "range",
     "attributes": {
      "Action Correctness": "Wrong Action, corrected by student",
      "Incorrect Action Explanation": "The student gets distracted and drops the drip tray.",
      "Incorrect Action Corrected by": "none",
      "Verb": "drop",
      "Adjective": "none",
      "Noun": "drip_tray",
      "adverbial": "none"
     },
     "end": 50.623
    },
    {
     "id": 45,
     "label": "Conversation",
     "start": 50.378,
     "type": "range",
     "attributes": {
      "Conversation Purpose": "instructor-start-conversation_correct the wrong action",
      "sequence": "24",
      "Transcription": "Put it in front."
     },
     "end": 51.632
    },
    {
     "id": 47,
     "label": "Fine grained action",
     "start": 50.966,
     "type": "range",
     "attributes": {
      "Action Correctness": "Correct Action",
      "Incorrect Action Explanation": "none",
      "Incorrect Action Corrected by": "none",
      "Verb": "lift",
      "Adjective": "none",
      "Noun": "drip_tray",
      "adverbial": "none"
     },
     "end": 51.64
    },
    {
     "id": 48,
     "label": "Conversation",
     "start": 52.03137591623037,
     "type": "range",
     "attributes": {
      "Conversation Purpose": "student-start-conversation_ask questions",
      "Transcription": "In here?",
      "Conversation Purpose -- Other": "none"
     },
     "end": 52.79537591623036
    },
    {
     "id": 50,
     "label": "Fine grained action",
     "start": 52.099,
     "type": "range",
     "attributes": {
      "Action Correctness": "Correct Action",
      "Incorrect Action Explanation": "none",
      "Incorrect Action Corrected by": "none",
      "Verb": "place",
      "Adjective": "none",
      "Noun": "cup",
      "adverbial": "none"
     },
     "end": 52.82
    },
    {
     "id": 49,
     "label": "Conversation",
     "start": 52.565,
     "type": "range",
     "attributes": {
      "Conversation Purpose": "instructor-reply-to-student_confirming past or future action",
      "sequence": "none",
      "Transcription": "Yeah.",
      "Transcription Confidence": "none"
     },
     "end": 53.306
    },
    {
     "id": 51,
     "label": "Fine grained action",
     "start": 53.082,
     "type": "range",
     "attributes": {
      "Action Correctness": "Correct Action",
      "Incorrect Action Explanation": "none",
      "Incorrect Action Corrected by": "none",
      "Verb": "press",
      "Adjective": "green",
      "Noun": "button",
      "adverbial": "none"
     },
     "end": 55.3
    },
    {
     "id": 52,
     "label": "Conversation",
     "start": 54.024,
     "type": "range",
     "attributes": {
      "Conversation Purpose": "student-start-conversation_ask questions",
      "Transcription": "And start it?",
      "Conversation Purpose -- Other": "none"
     },
     "end": 54.973
    },
    {
     "id": 54,
     "label": "Conversation",
     "start": 58.253,
     "type": "range",
     "attributes": {
      "Conversation Purpose": "instructor-start-conversation_confirming the previous action",
      "Transcription": "Yeah."
     },
     "end": 60.501
    }
   ],
   "taskId": "63dadf329084fb5254bc4df1",
   "taskType": "make coffee with nespresso machine",
   "video_name": "R035-12July-Nespresso"
  },
  "hierarchy": {
   "schema_version": "hierarchical-execution-dag-v2",
   "provenance": "offline_source_reconstruction",
   "structure_note": "Three source-ordered candidate subtasks reconstruct the Nespresso demonstration. Within S_WATER, F10 and F13 are parallel roots and G15 joins the opened lid and grasped glass before pouring. Within S_CAPSULE, F23/F25 and F28/F26 are parallel pairs; the shared AND gate G29 requires both branches before capsule placement. Parallelism is a logical execution candidate, not a claim that the original performer acted simultaneously. Wrong actions remain deviations linked to assistant prompts. All groupings, dependencies, cues, and the success path are unreviewed.",
   "source_coarse_events": [
    {
     "source_event_id": 8,
     "label": "Coarse grained action",
     "start": 10.845,
     "end": 23.2,
     "attributes": {
      "Action sentence": "The student pours water into the water container.",
      "Verb": "load",
      "Adjective": "none",
      "Noun": "water"
     },
     "instruction": "The student pours water into the water container."
    },
    {
     "source_event_id": 20,
     "label": "Coarse grained action",
     "start": 25.1,
     "end": 43,
     "attributes": {
      "Action sentence": "The student insert the capsule in the capsule coffee machine.",
      "Verb": "insert",
      "Noun": "coffee_capsule"
     },
     "instruction": "The student insert the capsule in the capsule coffee machine."
    },
    {
     "source_event_id": 35,
     "label": "Coarse grained action",
     "start": 43.3,
     "end": 65.2,
     "attributes": {
      "Action sentence": "The student makes a cup of coffee.",
      "Verb": "make",
      "Noun": "coffee"
     },
     "instruction": "The student makes a cup of coffee."
    }
   ],
   "multimodal_prompt_spec": {
    "schema_version": "multimodal-assistant-cue-v1",
    "candidate_modalities": [
     "point",
     "arrow"
    ],
    "selection_policy": "select_one_modality_and_parameters",
    "coordinate_space": "normalized_xy",
    "coordinate_origin": "top_left",
    "radius_reference": "frame_width",
    "generator_provenance": "rule_based_common_sense_demo"
   },
   "subtasks": [
    {
     "id": "S_WATER",
     "label": "Derived subtask candidate",
     "provenance": "trial_subtask_candidate",
     "instruction": "Prepare water for brewing",
     "source_event_ids": [
      10,
      12,
      13,
      15,
      17
     ],
     "guidance_event_ids": [],
     "start": 11.927,
     "end": 20.2,
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "id": "S_CAPSULE",
     "label": "Derived subtask candidate",
     "provenance": "trial_subtask_candidate",
     "instruction": "Prepare and insert the coffee capsule",
     "source_event_ids": [
      23,
      25,
      26,
      28,
      29,
      33
     ],
     "guidance_event_ids": [],
     "start": 27.1,
     "end": 42.5,
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "id": "S_BREW",
     "label": "Derived subtask candidate",
     "provenance": "trial_subtask_candidate",
     "instruction": "Position the cup and start brewing",
     "source_event_ids": [
      40,
      43,
      47,
      50,
      51
     ],
     "guidance_event_ids": [],
     "start": 46.1,
     "end": 55.3,
     "review": {
      "status": "unreviewed"
     }
    }
   ],
   "steps": [
    {
     "id": "F10",
     "parent_subtask_id": "S_WATER",
     "source_event_ids": [
      10
     ],
     "label": "Fine grained action",
     "instruction": "grab lid",
     "start": 11.927,
     "end": 12.451,
     "evidence_events": [
      {
       "source_event_id": 10,
       "label": "Fine grained action",
       "start": 11.927,
       "end": 12.451,
       "attributes": {
        "Action Correctness": "Correct Action",
        "Incorrect Action Explanation": "none",
        "Incorrect Action Corrected by": "none",
        "Verb": "grab",
        "Adjective": "none",
        "Noun": "lid",
        "adverbial": "none"
       }
      }
     ],
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "id": "F12",
     "parent_subtask_id": "S_WATER",
     "source_event_ids": [
      12
     ],
     "label": "Fine grained action",
     "instruction": "open lid",
     "start": 12.503,
     "end": 13.545,
     "evidence_events": [
      {
       "source_event_id": 12,
       "label": "Fine grained action",
       "start": 12.503,
       "end": 13.545,
       "attributes": {
        "Action Correctness": "Correct Action",
        "Incorrect Action Explanation": "none",
        "Incorrect Action Corrected by": "none",
        "Verb": "open",
        "Adjective": "none",
        "Noun": "lid",
        "adverbial": "none"
       }
      }
     ],
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "id": "F13",
     "parent_subtask_id": "S_WATER",
     "source_event_ids": [
      13
     ],
     "label": "Fine grained action",
     "instruction": "grab glass",
     "start": 14.069,
     "end": 14.6,
     "evidence_events": [
      {
       "source_event_id": 13,
       "label": "Fine grained action",
       "start": 14.069,
       "end": 14.6,
       "attributes": {
        "Action Correctness": "Correct Action",
        "Incorrect Action Explanation": "none",
        "Incorrect Action Corrected by": "none",
        "Verb": "grab",
        "Adjective": "none",
        "Noun": "glass",
        "adverbial": "none"
       }
      }
     ],
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "id": "F15",
     "parent_subtask_id": "S_WATER",
     "source_event_ids": [
      15
     ],
     "label": "Fine grained action",
     "instruction": "pour water",
     "start": 16.2,
     "end": 18.811,
     "evidence_events": [
      {
       "source_event_id": 15,
       "label": "Fine grained action",
       "start": 16.2,
       "end": 18.811,
       "attributes": {
        "Action Correctness": "Correct Action",
        "Incorrect Action Explanation": "none",
        "Incorrect Action Corrected by": "none",
        "Verb": "pour",
        "Adjective": "none",
        "Noun": "water",
        "adverbial": "none"
       }
      }
     ],
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "id": "F17",
     "parent_subtask_id": "S_WATER",
     "source_event_ids": [
      17
     ],
     "label": "Fine grained action",
     "instruction": "place cup",
     "start": 19.072,
     "end": 20.2,
     "evidence_events": [
      {
       "source_event_id": 17,
       "label": "Fine grained action",
       "start": 19.072,
       "end": 20.2,
       "attributes": {
        "Action Correctness": "Correct Action",
        "Incorrect Action Explanation": "none",
        "Incorrect Action Corrected by": "none",
        "Verb": "place",
        "Adjective": "none",
        "Noun": "cup",
        "adverbial": "none"
       }
      }
     ],
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "id": "F23",
     "parent_subtask_id": "S_CAPSULE",
     "source_event_ids": [
      23
     ],
     "label": "Fine grained action",
     "instruction": "grab lever",
     "start": 27.1,
     "end": 27.917,
     "evidence_events": [
      {
       "source_event_id": 23,
       "label": "Fine grained action",
       "start": 27.1,
       "end": 27.917,
       "attributes": {
        "Action Correctness": "Correct Action",
        "Incorrect Action Explanation": "none",
        "Incorrect Action Corrected by": "none",
        "Verb": "grab",
        "Adjective": "top",
        "Noun": "lever",
        "adverbial": "none"
       }
      }
     ],
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "id": "F25",
     "parent_subtask_id": "S_CAPSULE",
     "source_event_ids": [
      25
     ],
     "label": "Fine grained action",
     "instruction": "grab coffee_capsule",
     "start": 28.996,
     "end": 30.95,
     "evidence_events": [
      {
       "source_event_id": 25,
       "label": "Fine grained action",
       "start": 28.996,
       "end": 30.95,
       "attributes": {
        "Action Correctness": "Correct Action",
        "Incorrect Action Explanation": "none",
        "Incorrect Action Corrected by": "none",
        "Verb": "grab",
        "Adjective": "none",
        "Noun": "coffee_capsule",
        "adverbial": "none"
       }
      }
     ],
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "id": "F26",
     "parent_subtask_id": "S_CAPSULE",
     "source_event_ids": [
      26
     ],
     "label": "Fine grained action",
     "instruction": "lift coffee_capsule",
     "start": 31.097,
     "end": 32.933,
     "evidence_events": [
      {
       "source_event_id": 26,
       "label": "Fine grained action",
       "start": 31.097,
       "end": 32.933,
       "attributes": {
        "Action Correctness": "Correct Action",
        "Incorrect Action Explanation": "none",
        "Incorrect Action Corrected by": "none",
        "Verb": "lift",
        "Adjective": "none",
        "Noun": "coffee_capsule",
        "adverbial": "none"
       }
      }
     ],
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "id": "F28",
     "parent_subtask_id": "S_CAPSULE",
     "source_event_ids": [
      28
     ],
     "label": "Fine grained action",
     "instruction": "lift lever",
     "start": 33.162,
     "end": 34.4,
     "evidence_events": [
      {
       "source_event_id": 28,
       "label": "Fine grained action",
       "start": 33.162,
       "end": 34.4,
       "attributes": {
        "Action Correctness": "Correct Action",
        "Incorrect Action Explanation": "none",
        "Incorrect Action Corrected by": "none",
        "Verb": "lift",
        "Adjective": "top",
        "Noun": "lever",
        "adverbial": "none"
       }
      }
     ],
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "id": "F29",
     "parent_subtask_id": "S_CAPSULE",
     "source_event_ids": [
      29
     ],
     "label": "Fine grained action",
     "instruction": "place coffee_capsule",
     "start": 35.2,
     "end": 38.7,
     "evidence_events": [
      {
       "source_event_id": 29,
       "label": "Fine grained action",
       "start": 35.2,
       "end": 38.7,
       "attributes": {
        "Action Correctness": "Correct Action",
        "Incorrect Action Explanation": "none",
        "Incorrect Action Corrected by": "none",
        "Verb": "place",
        "Adjective": "none",
        "Noun": "coffee_capsule",
        "adverbial": "none"
       }
      }
     ],
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "id": "F33",
     "parent_subtask_id": "S_CAPSULE",
     "source_event_ids": [
      33
     ],
     "label": "Fine grained action",
     "instruction": "close lever",
     "start": 40.1,
     "end": 42.5,
     "evidence_events": [
      {
       "source_event_id": 33,
       "label": "Fine grained action",
       "start": 40.1,
       "end": 42.5,
       "attributes": {
        "Action Correctness": "Correct Action",
        "Incorrect Action Explanation": "none",
        "Incorrect Action Corrected by": "none",
        "Verb": "close",
        "Adjective": "none",
        "Noun": "lever",
        "adverbial": "none"
       }
      }
     ],
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "id": "F40",
     "parent_subtask_id": "S_BREW",
     "source_event_ids": [
      40
     ],
     "label": "Fine grained action",
     "instruction": "grab drip_tray",
     "start": 46.1,
     "end": 46.7,
     "evidence_events": [
      {
       "source_event_id": 40,
       "label": "Fine grained action",
       "start": 46.1,
       "end": 46.7,
       "attributes": {
        "Action Correctness": "Correct Action",
        "Incorrect Action Explanation": "none",
        "Incorrect Action Corrected by": "none",
        "Verb": "grab",
        "Adjective": "none",
        "Noun": "drip_tray",
        "adverbial": "none"
       }
      }
     ],
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "id": "F43",
     "parent_subtask_id": "S_BREW",
     "source_event_ids": [
      43
     ],
     "label": "Fine grained action",
     "instruction": "hold drip_tray",
     "start": 48.1,
     "end": 49.817,
     "evidence_events": [
      {
       "source_event_id": 43,
       "label": "Fine grained action",
       "start": 48.1,
       "end": 49.817,
       "attributes": {
        "Action Correctness": "Correct Action",
        "Incorrect Action Explanation": "none",
        "Incorrect Action Corrected by": "none",
        "Verb": "hold",
        "Adjective": "none",
        "Noun": "drip_tray",
        "adverbial": "none"
       }
      }
     ],
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "id": "F47",
     "parent_subtask_id": "S_BREW",
     "source_event_ids": [
      47
     ],
     "label": "Fine grained action",
     "instruction": "lift drip_tray",
     "start": 50.966,
     "end": 51.64,
     "evidence_events": [
      {
       "source_event_id": 47,
       "label": "Fine grained action",
       "start": 50.966,
       "end": 51.64,
       "attributes": {
        "Action Correctness": "Correct Action",
        "Incorrect Action Explanation": "none",
        "Incorrect Action Corrected by": "none",
        "Verb": "lift",
        "Adjective": "none",
        "Noun": "drip_tray",
        "adverbial": "none"
       }
      }
     ],
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "id": "F50",
     "parent_subtask_id": "S_BREW",
     "source_event_ids": [
      50
     ],
     "label": "Fine grained action",
     "instruction": "place cup",
     "start": 52.099,
     "end": 52.82,
     "evidence_events": [
      {
       "source_event_id": 50,
       "label": "Fine grained action",
       "start": 52.099,
       "end": 52.82,
       "attributes": {
        "Action Correctness": "Correct Action",
        "Incorrect Action Explanation": "none",
        "Incorrect Action Corrected by": "none",
        "Verb": "place",
        "Adjective": "none",
        "Noun": "cup",
        "adverbial": "none"
       }
      }
     ],
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "id": "F51",
     "parent_subtask_id": "S_BREW",
     "source_event_ids": [
      51
     ],
     "label": "Fine grained action",
     "instruction": "press button",
     "start": 53.082,
     "end": 55.3,
     "evidence_events": [
      {
       "source_event_id": 51,
       "label": "Fine grained action",
       "start": 53.082,
       "end": 55.3,
       "attributes": {
        "Action Correctness": "Correct Action",
        "Incorrect Action Explanation": "none",
        "Incorrect Action Corrected by": "none",
        "Verb": "press",
        "Adjective": "green",
        "Noun": "button",
        "adverbial": "none"
       }
      }
     ],
     "review": {
      "status": "unreviewed"
     }
    }
   ],
   "deviations": [
    {
     "id": "D24",
     "target_step_id": "F28",
     "source_event_id": 24,
     "label": "Fine grained action",
     "start": 27.987,
     "end": 28.617,
     "attributes": {
      "Action Correctness": "Wrong Action, corrected by instructor verbally",
      "Incorrect Action Explanation": "The student tries to lift the lever but the instructor tells to take a capsule first.",
      "Incorrect Action Corrected by": "45",
      "Verb": "lift",
      "Adjective": "none",
      "Noun": "lever",
      "adverbial": "none"
     },
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "id": "D46",
     "target_step_id": "F47",
     "source_event_id": 46,
     "label": "Fine grained action",
     "start": 49.936,
     "end": 50.623,
     "attributes": {
      "Action Correctness": "Wrong Action, corrected by student",
      "Incorrect Action Explanation": "The student gets distracted and drops the drip tray.",
      "Incorrect Action Corrected by": "none",
      "Verb": "drop",
      "Adjective": "none",
      "Noun": "drip_tray",
      "adverbial": "none"
     },
     "review": {
      "status": "unreviewed"
     }
    }
   ],
   "assistant_prompts": [
    {
     "id": "P24",
     "trigger_deviation_id": "D24",
     "target_step_id": "F28",
     "available_at": 28.617,
     "suggested_message": "Lift the lever to open the capsule compartment before placing the capsule.",
     "recovery_event_ids": [
      28
     ],
     "provenance": "trial_assistant_candidate",
     "observed_in_source_conversation": false,
     "multimodal_cue": {
      "modality": "arrow",
      "frame_time": 28.617,
      "display_until": 34.4,
      "coordinate_space": "normalized_xy",
      "coordinate_origin": "top_left",
      "target": "Nespresso lever",
      "rationale": "An arrow identifies the lever that must be lifted; this is a static rule-based demo, not VLM output.",
      "selection_provenance": "rule_based_common_sense_demo",
      "parameters": {
       "x1": 0.88,
       "y1": 0.2,
       "x2": 0.73,
       "y2": 0.41,
       "stroke_width": 5,
       "color": "#e5483f"
      },
      "review": {
       "status": "unreviewed"
      }
     },
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "id": "P46",
     "trigger_deviation_id": "D46",
     "target_step_id": "F47",
     "available_at": 50.623,
     "suggested_message": "Pick up the drip tray and position it beneath the outlet before placing the cup.",
     "recovery_event_ids": [
      47
     ],
     "provenance": "trial_assistant_candidate",
     "observed_in_source_conversation": false,
     "multimodal_cue": {
      "modality": "point",
      "frame_time": 50.623,
      "display_until": 51.64,
      "coordinate_space": "normalized_xy",
      "coordinate_origin": "top_left",
      "target": "drip tray beneath the outlet",
      "rationale": "A point marks the drip-tray recovery area; this is a static rule-based demo, not VLM output.",
      "selection_provenance": "rule_based_common_sense_demo",
      "parameters": {
       "x": 0.63,
       "y": 0.65,
       "radius": 0.016,
       "color": "#e5483f"
      },
      "review": {
       "status": "unreviewed"
      }
     },
     "review": {
      "status": "unreviewed"
     }
    }
   ],
   "membership_edges": [
    [
     "S_WATER",
     "F10"
    ],
    [
     "S_WATER",
     "F12"
    ],
    [
     "S_WATER",
     "F13"
    ],
    [
     "S_WATER",
     "F15"
    ],
    [
     "S_WATER",
     "F17"
    ],
    [
     "S_CAPSULE",
     "F23"
    ],
    [
     "S_CAPSULE",
     "F25"
    ],
    [
     "S_CAPSULE",
     "F26"
    ],
    [
     "S_CAPSULE",
     "F28"
    ],
    [
     "S_CAPSULE",
     "F29"
    ],
    [
     "S_CAPSULE",
     "F33"
    ],
    [
     "S_BREW",
     "F40"
    ],
    [
     "S_BREW",
     "F43"
    ],
    [
     "S_BREW",
     "F47"
    ],
    [
     "S_BREW",
     "F50"
    ],
    [
     "S_BREW",
     "F51"
    ]
   ],
   "dependency_edges": [
    {
     "from": "F10",
     "to": "F12",
     "type": "prerequisite",
     "rationale": "The lid must be grasped before it can be opened.",
     "confidence": "high",
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "from": "F12",
     "to": "F15",
     "type": "prerequisite",
     "rationale": "The reservoir lid must be open before water can be poured.",
     "confidence": "high",
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "from": "F13",
     "to": "F15",
     "type": "prerequisite",
     "rationale": "A glass must be available to carry the water.",
     "confidence": "high",
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "from": "F15",
     "to": "F17",
     "type": "prerequisite",
     "rationale": "The glass can be placed after pouring.",
     "confidence": "high",
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "from": "F17",
     "to": "F23",
     "type": "prerequisite",
     "rationale": "This candidate preserves the observed coarse-stage order before capsule preparation.",
     "confidence": "medium",
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "from": "F17",
     "to": "F25",
     "type": "prerequisite",
     "rationale": "This candidate preserves the observed coarse-stage order before capsule preparation.",
     "confidence": "medium",
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "from": "F23",
     "to": "F28",
     "type": "prerequisite",
     "rationale": "The lever is grasped before it is lifted.",
     "confidence": "high",
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "from": "F25",
     "to": "F26",
     "type": "prerequisite",
     "rationale": "The capsule is grasped before it is lifted.",
     "confidence": "high",
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "from": "F28",
     "to": "F29",
     "type": "prerequisite",
     "rationale": "The lever must be raised to open the capsule compartment.",
     "confidence": "high",
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "from": "F26",
     "to": "F29",
     "type": "prerequisite",
     "rationale": "The capsule must be lifted and ready before placement.",
     "confidence": "high",
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "from": "F29",
     "to": "F33",
     "type": "prerequisite",
     "rationale": "The capsule must be in place before the lever is closed.",
     "confidence": "high",
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "from": "F33",
     "to": "F40",
     "type": "prerequisite",
     "rationale": "This candidate preserves the observed order between capsule loading and brewing preparation.",
     "confidence": "medium",
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "from": "F40",
     "to": "F43",
     "type": "prerequisite",
     "rationale": "The drip tray is grasped before it is held and repositioned.",
     "confidence": "high",
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "from": "F43",
     "to": "F47",
     "type": "prerequisite",
     "rationale": "The dropped tray must be lifted before cup placement.",
     "confidence": "high",
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "from": "F47",
     "to": "F50",
     "type": "prerequisite",
     "rationale": "The drip tray must be recovered before the cup is positioned.",
     "confidence": "high",
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "from": "F50",
     "to": "F51",
     "type": "prerequisite",
     "rationale": "The cup must be beneath the outlet before brewing starts.",
     "confidence": "high",
     "review": {
      "status": "unreviewed"
     }
    }
   ],
   "step_conditions": [
    {
     "step_id": "F12",
     "operator": "all_of",
     "required_step_ids": [
      "F10"
     ],
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "step_id": "F15",
     "operator": "all_of",
     "required_step_ids": [
      "F12",
      "F13"
     ],
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "step_id": "F17",
     "operator": "all_of",
     "required_step_ids": [
      "F15"
     ],
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "step_id": "F23",
     "operator": "all_of",
     "required_step_ids": [
      "F17"
     ],
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "step_id": "F25",
     "operator": "all_of",
     "required_step_ids": [
      "F17"
     ],
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "step_id": "F28",
     "operator": "all_of",
     "required_step_ids": [
      "F23"
     ],
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "step_id": "F26",
     "operator": "all_of",
     "required_step_ids": [
      "F25"
     ],
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "step_id": "F29",
     "operator": "all_of",
     "required_step_ids": [
      "F28",
      "F26"
     ],
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "step_id": "F33",
     "operator": "all_of",
     "required_step_ids": [
      "F29"
     ],
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "step_id": "F40",
     "operator": "all_of",
     "required_step_ids": [
      "F33"
     ],
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "step_id": "F43",
     "operator": "all_of",
     "required_step_ids": [
      "F40"
     ],
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "step_id": "F47",
     "operator": "all_of",
     "required_step_ids": [
      "F43"
     ],
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "step_id": "F50",
     "operator": "all_of",
     "required_step_ids": [
      "F47"
     ],
     "review": {
      "status": "unreviewed"
     }
    },
    {
     "step_id": "F51",
     "operator": "all_of",
     "required_step_ids": [
      "F50"
     ],
     "review": {
      "status": "unreviewed"
     }
    }
   ],
   "success_condition": {
    "operator": "all_of",
    "paths": [
     {
      "id": "R_COFFEE",
      "label": "完成加水、胶囊装载与咖啡出品",
      "required_step_ids": [
       "F10",
       "F12",
       "F13",
       "F15",
       "F17",
       "F23",
       "F25",
       "F26",
       "F28",
       "F29",
       "F33",
       "F40",
       "F43",
       "F47",
       "F50",
       "F51"
      ],
      "review": {
       "status": "unreviewed"
      }
     }
    ],
    "review": {
     "status": "unreviewed"
    }
   },
   "execution_tree": {
    "schema_version": "subtask-step-logic-tree-v2",
    "subtask_sequence": [
     "S_WATER",
     "S_CAPSULE",
     "S_BREW"
    ],
    "trees": [
     {
      "subtask_id": "S_WATER",
      "root_step_ids": [
       "F10",
       "F13"
      ],
      "nodes": [
       {
        "id": "F10",
        "kind": "step",
        "step_id": "F10",
        "child_logic_ids": [
         "G12"
        ]
       },
       {
        "id": "F12",
        "kind": "step",
        "step_id": "F12",
        "child_logic_ids": [
         "G15"
        ]
       },
       {
        "id": "F13",
        "kind": "step",
        "step_id": "F13",
        "child_logic_ids": [
         "G15"
        ]
       },
       {
        "id": "F15",
        "kind": "step",
        "step_id": "F15",
        "child_logic_ids": [
         "G17"
        ]
       },
       {
        "id": "F17",
        "kind": "step",
        "step_id": "F17",
        "child_logic_ids": []
       },
       {
        "id": "G12",
        "kind": "logic",
        "operator": "all_of",
        "input_step_ids": [
         "F10"
        ],
        "child_step_ids": [
         "F12"
        ],
        "review": {
         "status": "unreviewed"
        }
       },
       {
        "id": "G15",
        "kind": "logic",
        "operator": "all_of",
        "input_step_ids": [
         "F12",
         "F13"
        ],
        "child_step_ids": [
         "F15"
        ],
        "review": {
         "status": "unreviewed"
        }
       },
       {
        "id": "G17",
        "kind": "logic",
        "operator": "all_of",
        "input_step_ids": [
         "F15"
        ],
        "child_step_ids": [
         "F17"
        ],
        "review": {
         "status": "unreviewed"
        }
       }
      ],
      "review": {
       "status": "unreviewed"
      }
     },
     {
      "subtask_id": "S_CAPSULE",
      "root_step_ids": [
       "F23",
       "F25"
      ],
      "nodes": [
       {
        "id": "F23",
        "kind": "step",
        "step_id": "F23",
        "child_logic_ids": [
         "G28"
        ]
       },
       {
        "id": "F25",
        "kind": "step",
        "step_id": "F25",
        "child_logic_ids": [
         "G26"
        ]
       },
       {
        "id": "F28",
        "kind": "step",
        "step_id": "F28",
        "child_logic_ids": [
         "G29"
        ]
       },
       {
        "id": "F26",
        "kind": "step",
        "step_id": "F26",
        "child_logic_ids": [
         "G29"
        ]
       },
       {
        "id": "F29",
        "kind": "step",
        "step_id": "F29",
        "child_logic_ids": [
         "G33"
        ]
       },
       {
        "id": "F33",
        "kind": "step",
        "step_id": "F33",
        "child_logic_ids": []
       },
       {
        "id": "G28",
        "kind": "logic",
        "operator": "all_of",
        "input_step_ids": [
         "F23"
        ],
        "child_step_ids": [
         "F28"
        ],
        "review": {
         "status": "unreviewed"
        }
       },
       {
        "id": "G26",
        "kind": "logic",
        "operator": "all_of",
        "input_step_ids": [
         "F25"
        ],
        "child_step_ids": [
         "F26"
        ],
        "review": {
         "status": "unreviewed"
        }
       },
       {
        "id": "G29",
        "kind": "logic",
        "operator": "all_of",
        "input_step_ids": [
         "F28",
         "F26"
        ],
        "child_step_ids": [
         "F29"
        ],
        "review": {
         "status": "unreviewed"
        }
       },
       {
        "id": "G33",
        "kind": "logic",
        "operator": "all_of",
        "input_step_ids": [
         "F29"
        ],
        "child_step_ids": [
         "F33"
        ],
        "review": {
         "status": "unreviewed"
        }
       }
      ],
      "review": {
       "status": "unreviewed"
      }
     },
     {
      "subtask_id": "S_BREW",
      "root_step_ids": [
       "F40"
      ],
      "nodes": [
       {
        "id": "F40",
        "kind": "step",
        "step_id": "F40",
        "child_logic_ids": [
         "G43"
        ]
       },
       {
        "id": "F43",
        "kind": "step",
        "step_id": "F43",
        "child_logic_ids": [
         "G47"
        ]
       },
       {
        "id": "F47",
        "kind": "step",
        "step_id": "F47",
        "child_logic_ids": [
         "G50"
        ]
       },
       {
        "id": "F50",
        "kind": "step",
        "step_id": "F50",
        "child_logic_ids": [
         "G51"
        ]
       },
       {
        "id": "F51",
        "kind": "step",
        "step_id": "F51",
        "child_logic_ids": []
       },
       {
        "id": "G43",
        "kind": "logic",
        "operator": "all_of",
        "input_step_ids": [
         "F40"
        ],
        "child_step_ids": [
         "F43"
        ],
        "review": {
         "status": "unreviewed"
        }
       },
       {
        "id": "G47",
        "kind": "logic",
        "operator": "all_of",
        "input_step_ids": [
         "F43"
        ],
        "child_step_ids": [
         "F47"
        ],
        "review": {
         "status": "unreviewed"
        }
       },
       {
        "id": "G50",
        "kind": "logic",
        "operator": "all_of",
        "input_step_ids": [
         "F47"
        ],
        "child_step_ids": [
         "F50"
        ],
        "review": {
         "status": "unreviewed"
        }
       },
       {
        "id": "G51",
        "kind": "logic",
        "operator": "all_of",
        "input_step_ids": [
         "F50"
        ],
        "child_step_ids": [
         "F51"
        ],
        "review": {
         "status": "unreviewed"
        }
       }
      ],
      "review": {
       "status": "unreviewed"
      }
     }
    ],
    "review": {
     "status": "unreviewed"
    }
   },
   "review": {
    "status": "unreviewed"
   }
  },
  "versions": [
   {
    "id": "G0",
    "effective_at": 0,
    "trigger": "goal_received",
    "provenance": "goal_prior",
    "source_note": "Offline candidate plan for the Nespresso goal; parallel branches express logical independence rather than observed simultaneity.",
    "nodes": [
     {
      "id": "A1",
      "group": "Prepare water",
      "instruction": "Prepare and pour water for brewing",
      "completion_criterion": "Water has been poured into the reservoir and the glass is placed down."
     },
     {
      "id": "A2",
      "group": "Load capsule",
      "instruction": "Prepare and insert the coffee capsule",
      "completion_criterion": "The capsule is inserted and the lever is closed."
     },
     {
      "id": "A3",
      "group": "Brew coffee",
      "instruction": "Position the cup and start brewing",
      "completion_criterion": "The drip tray and cup are positioned and the brew button has been pressed."
     }
    ],
    "edges": [
     [
      "A1",
      "A2"
     ],
     [
      "A2",
      "A3"
     ]
    ],
    "review": {
     "status": "unreviewed"
    }
   }
  ],
  "updates": [
   {
    "id": "U1",
    "time": 20.2,
    "graph_version": "G0",
    "node_id": "A1",
    "state": "complete",
    "source_event_ids": [
     10,
     12,
     13,
     15,
     17
    ],
    "evidence": {
     "type": "video",
     "window": [
      11.927,
      20.2
     ],
     "description": "The reservoir is opened, water is poured, and the glass is placed down.",
     "confidence": "high"
    },
    "review": {
     "status": "unreviewed"
    }
   },
   {
    "id": "U2",
    "time": 42.5,
    "graph_version": "G0",
    "node_id": "A2",
    "state": "complete",
    "source_event_ids": [
     23,
     25,
     26,
     28,
     29,
     33
    ],
    "evidence": {
     "type": "video",
     "window": [
      27.1,
      42.5
     ],
     "description": "Both preparation branches are complete; the capsule is placed and the lever is closed.",
     "confidence": "high"
    },
    "review": {
     "status": "unreviewed"
    }
   },
   {
    "id": "U3",
    "time": 55.3,
    "graph_version": "G0",
    "node_id": "A3",
    "state": "complete",
    "source_event_ids": [
     40,
     43,
     47,
     50,
     51
    ],
    "evidence": {
     "type": "video",
     "window": [
      46.1,
      55.3
     ],
     "description": "The drip tray is recovered, the cup is positioned, and the brew button is pressed.",
     "confidence": "high"
    },
    "review": {
     "status": "unreviewed"
    }
   }
  ],
  "issues": [
   {
    "time": 27.987,
    "type": "mistaken_action",
    "node_ids": [
     "A2"
    ],
    "source_event_ids": [
     24
    ],
    "description": "The early lever lift is a wrong action and is linked to a suggested assistant prompt rather than a nominal step.",
    "review": {
     "status": "unreviewed"
    }
   },
   {
    "time": 49.936,
    "type": "accidental_drop_and_recovery",
    "node_ids": [
     "A3"
    ],
    "source_event_ids": [
     46,
     47
    ],
    "description": "The dropped drip tray remains a deviation followed by recovery evidence within the brewing subtask.",
    "review": {
     "status": "unreviewed"
    }
   },
   {
    "time": 0,
    "type": "timeline_difference",
    "node_ids": [],
    "description": "The extracted MP4 duration is 65.439333 s while the final narration ends at 65.2 s. The MP4 timeline is used without rescaling.",
    "review": {
     "status": "unreviewed"
    }
   },
   {
    "time": 0,
    "type": "review_scope_limit",
    "node_ids": [],
    "description": "Sparse frames and four targeted images were reviewed; audio was not independently reviewed.",
    "review": {
     "status": "unreviewed"
    }
   }
  ]
 }
};
